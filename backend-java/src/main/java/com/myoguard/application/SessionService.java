package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.myoguard.application.realtime.PredictionDispatcher;
import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.realtime.SessionStateWriter;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.common.PageResult;
import com.myoguard.config.JacksonConfig;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.enums.SimulationProfile;
import com.myoguard.domain.enums.SourceType;
import com.myoguard.dto.CreateSessionRequest;
import com.myoguard.dto.UpdateSessionFlagsRequest;
import com.myoguard.dto.SimulationRequest;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.SubjectEntity;
import com.myoguard.entity.UserEntity;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.infrastructure.redis.DeviceOnlineService;
import com.myoguard.integration.storage.SignalStorage;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.SubjectRepository;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.vo.AnalysisSummaryVO;
import com.myoguard.vo.SessionStateVO;
import com.myoguard.vo.SessionVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Session CRUD and lifecycle (contract section 7), including the simulation data source. */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionService {
    /** FES patch: 12 monopolar electrodes CH1..CH12 (paper Fig.S19); LEFT / RIGHT kept for 2-channel sessions. */
    public static final List<String> PATCH_CHANNELS = List.of("CH1", "CH2", "CH3", "CH4", "CH5", "CH6",
            "CH7", "CH8", "CH9", "CH10", "CH11", "CH12");
    private static final Set<String> VALID_CHANNELS = Set.of("LEFT", "RIGHT", "CH1", "CH2", "CH3", "CH4", "CH5", "CH6",
            "CH7", "CH8", "CH9", "CH10", "CH11", "CH12");

    private final SessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final SubjectRepository subjectRepository;
    private final AccessGuard guard;
    private final NotificationService notificationService;
    private final SessionRuntimeRegistry registry;
    private final PredictionDispatcher dispatcher;
    private final SimulationService simulationService;
    private final SignalStorage storage;
    private final SessionStateWriter stateWriter;
    private final RealtimePublisher publisher;
    private final DeviceOnlineService deviceOnline;
    private final SessionSummaryService summaryService;
    private final JsonCodec json;
    private final BaselineService baselineService;

    // ---------------------------------------------------------------- CRUD

    public Map<String, Object> create(CreateSessionRequest req) {
        CurrentUser u = guard.user();
        Long userId = req.getUserId() == null ? u.userId() : req.getUserId();
        if (!u.isPrivileged() && !userId.equals(u.userId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "cannot create a session for another user");
        }
        Long experimentId = req.getExperimentId();
        if (req.getSubjectId() != null) {
            SubjectEntity subject = subjectRepository.getById(req.getSubjectId());
            if (subject == null) {
                throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "subject " + req.getSubjectId() + " not found");
            }
            if (experimentId == null) {
                experimentId = subject.getExperimentId();
            }
        }
        if (!userId.equals(u.userId()) || req.getSubjectId() != null || experimentId != null) {
            if (!u.isPrivileged()) {
                throw new BizException(ErrorCode.FORBIDDEN, "only researchers can link a session to a subject or experiment");
            }
            guard.checkResearchTarget(u, experimentId, req.getSubjectId());
        }
        UserEntity owner = userRepository.getById(userId);
        if (owner == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user " + userId + " not found");
        }
        int fs = req.getSamplingRate() == null ? 1000 : req.getSamplingRate();
        if (fs < 500 || fs > 4000) {
            throw new BizException(ErrorCode.SAMPLING_RATE_INVALID, "samplingRate must be within 500-4000 Hz");
        }
        List<String> channels = req.getChannels() == null || req.getChannels().isEmpty() ? PATCH_CHANNELS
                : req.getChannels().stream().map(c -> c == null ? "" : c.trim().toUpperCase()).toList();
        for (String ch : channels) {
            if (!VALID_CHANNELS.contains(ch)) {
                throw new BizException(ErrorCode.CHANNEL_MISSING, "unknown channel " + ch + " (allowed " + VALID_CHANNELS + ")");
            }
        }
        if (channels.stream().distinct().count() != channels.size()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "duplicate channels");
        }
        String source = req.getSourceType() == null ? SourceType.DEVICE.name() : req.getSourceType().toUpperCase();
        try {
            SourceType.valueOf(source);
        } catch (IllegalArgumentException e) {
            throw new BizException(ErrorCode.INVALID_PARAM, "sourceType must be DEVICE|SIMULATION|FILE_IMPORT|REPLAY");
        }
        if (req.getDeviceId() != null) {
            DeviceEntity d = deviceRepository.getById(req.getDeviceId());
            if (d == null) {
                throw new BizException(ErrorCode.DEVICE_NOT_FOUND, "device " + req.getDeviceId() + " not found");
            }
            // the device must be free or bound to the session owner (privileged users may assign any device)
            if (!u.isPrivileged() && d.getBoundUserId() != null && !d.getBoundUserId().equals(userId)) {
                throw new BizException(ErrorCode.FORBIDDEN, "device " + d.getDeviceCode() + " is bound to another user");
            }
            requireDeviceFree(source, req.getDeviceId(), null);
        }
        Integer planned = SourceType.FILE_IMPORT.name().equals(source) ? null : req.getPlannedDurationSeconds();
        if (planned != null && (planned < 60 || planned > 86_400)) {
            throw new BizException(ErrorCode.INVALID_PARAM, "plannedDurationSeconds must be within 60-86400");
        }
        SessionEntity s = new SessionEntity();
        s.setPlannedDurationSeconds(planned);
        s.setUserId(userId);
        s.setSubjectId(req.getSubjectId());
        s.setDeviceId(req.getDeviceId());
        s.setExperimentId(experimentId);
        s.setProtocol(req.getProtocol() == null ? "PROLONGED_SITTING" : req.getProtocol());
        s.setSamplingRate(fs);
        s.setChannels(String.join(",", channels));
        s.setSourceType(source);
        s.setRemarks(req.getRemarks());
        s.setStatus(SessionStatus.CREATED.name());
        s.setDurationSeconds(0.0);
        s.setTimeScale(1.0);
        s.setSampleCount(0L);
        s.setStorageType(storage.storageType());
        s.setDeleted(0);
        sessionRepository.save(s);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sessionId", s.getId());
        out.put("status", s.getStatus());
        return out;
    }

    public SessionVO detail(Long sessionId) {
        return toVO(guard.session(sessionId));
    }

    public PageResult<SessionVO> list(long page, long pageSize, String status, Long userId, String sourceType,
                                      Boolean pinned, Boolean archived) {
        CurrentUser u = guard.user();
        Long scoped = guard.scopeUser(userId);
        var q = sessionRepository.lambdaQuery();
        guard.restrictSessions(q, u);
        Page<SessionEntity> p = q
                .eq(scoped != null, SessionEntity::getUserId, scoped)
                .eq(status != null && !status.isBlank(), SessionEntity::getStatus, status)
                .eq(sourceType != null && !sourceType.isBlank(), SessionEntity::getSourceType, sourceType)
                .eq(pinned != null, SessionEntity::getPinned, pinned)
                .eq(archived != null, SessionEntity::getArchived, archived)
                .orderByDesc(SessionEntity::getCreatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, this::toVO);
    }

    /** Rename, pin ("标记") and archive. Live sessions cannot be archived. */
    public SessionVO updateFlags(Long sessionId, UpdateSessionFlagsRequest req) {
        SessionEntity s = guard.session(sessionId);
        if (Boolean.TRUE.equals(req.getArchived())) {
            SessionStatus st = SessionStatus.valueOf(s.getStatus());
            if (st == SessionStatus.RUNNING || st == SessionStatus.PAUSED) {
                throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "finish the session before archiving it");
            }
        }
        String title = req.getTitle() == null ? null : req.getTitle().strip();
        if (title != null && title.length() > 64) {
            throw new BizException(ErrorCode.INVALID_PARAM, "title must be at most 64 characters");
        }
        if (title == null && req.getPinned() == null && req.getArchived() == null) return toVO(s);
        sessionRepository.lambdaUpdate()
                .set(title != null, SessionEntity::getTitle, title == null || title.isEmpty() ? null : title)
                .set(req.getPinned() != null, SessionEntity::getPinned, req.getPinned())
                .set(req.getArchived() != null, SessionEntity::getArchived, req.getArchived())
                .eq(SessionEntity::getId, sessionId)
                .update();
        return toVO(guard.session(sessionId));
    }

    public void delete(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.RUNNING || st == SessionStatus.PAUSED || st == SessionStatus.CREATED) {
            terminate(s, SessionStatus.CANCELLED);
        }
        sessionRepository.removeById(sessionId);
    }

    public SessionVO toVO(SessionEntity s) {
        SessionRuntime rt = registry.get(s.getId());
        Double duration = rt != null ? Views.round(rt.elapsedSeconds(), 1) : s.getDurationSeconds();
        return SessionVO.builder()
                .sessionId(s.getId())
                .userId(s.getUserId())
                .subjectId(s.getSubjectId())
                .deviceId(s.getDeviceId())
                .experimentId(s.getExperimentId())
                .protocol(s.getProtocol())
                .samplingRate(s.getSamplingRate())
                .channels(SessionRuntimeRegistry.parseChannels(s.getChannels()))
                .sourceType(s.getSourceType())
                .status(s.getStatus())
                .remarks(s.getRemarks())
                .plannedDurationSeconds(s.getPlannedDurationSeconds())
                .durationSeconds(duration)
                .startTime(s.getStartTime())
                .endTime(s.getEndTime())
                .latestRiskScore(s.getLatestRiskScore())
                .latestRiskLevel(s.getLatestRiskLevel())
                .latestFatigueProbability(s.getLatestFatigueProbability())
                .timeScale(rt != null ? rt.getClock().scale() : s.getTimeScale())
                .sampleCount(rt != null ? rt.sampleCount() : (s.getSampleCount() == null ? 0 : s.getSampleCount()))
                .storageType(s.getStorageType())
                .analysisStatus(s.getAnalysisStatus())
                .simulationRunning(simulationService.isRunning(s.getId()))
                .title(s.getTitle())
                .pinned(Boolean.TRUE.equals(s.getPinned()))
                .archived(Boolean.TRUE.equals(s.getArchived()))
                .createdAt(s.getCreatedAt())
                .build();
    }

    // ---------------------------------------------------------------- lifecycle

    private void requireDeviceFree(String sourceType, Long deviceId, Long sessionId) {
        if (!SourceType.DEVICE.name().equals(sourceType)) {
            return;
        }
        SessionEntity other = sessionRepository.activeOnDevice(deviceId, sessionId);
        if (other != null) {
            String id = String.valueOf(other.getId());
            throw new BizException(ErrorCode.DEVICE_BUSY, "设备正在被会话 #" + id.substring(Math.max(0, id.length() - 6)) + " 使用");
        }
    }

    public SessionStateVO start(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        return startInternal(s);
    }

    private SessionStateVO startInternal(SessionEntity s) {
        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.RUNNING) {
            return state(s);
        }
        if (st == SessionStatus.FINISHED || st == SessionStatus.CANCELLED) {
            throw new BizException(ErrorCode.SESSION_ALREADY_FINISHED, "session already " + st);
        }
        if (st != SessionStatus.CREATED) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "cannot start a session in status " + st + " (use resume)");
        }
        if (SourceType.FILE_IMPORT.name().equals(s.getSourceType())) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "FILE_IMPORT sessions are started by POST /emg/import");
        }
        requireDeviceFree(s.getSourceType(), s.getDeviceId(), s.getId());
        s.setStatus(SessionStatus.RUNNING.name());
        s.setStartTime(LocalDateTime.now(JacksonConfig.ZONE));
        s.setStorageKey(storage.open(s.getId(), SessionRuntimeRegistry.parseChannels(s.getChannels()), s.getSamplingRate()));
        sessionRepository.updateById(s);
        SessionRuntime rt = registry.getOrCreate(s);
        rt.setStatus(SessionStatus.RUNNING);
        rt.getClock().start();
        stateWriter.write(rt);
        if (s.getDeviceId() != null) {
            deviceOnline.touch(s.getDeviceId(), s.getId());
        }
        publishStatus(s.getId(), SessionStatus.RUNNING, null);
        log.info("Session started: {}", s.getId());
        return state(s);
    }

    public SessionStateVO pause(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        if (!SessionStatus.RUNNING.name().equals(s.getStatus())) {
            throw new BizException(ErrorCode.SESSION_NOT_RUNNING, "session is " + s.getStatus());
        }
        SessionRuntime rt = registry.getOrCreate(s);
        synchronized (rt.getIngestLock()) {
            rt.setStatus(SessionStatus.PAUSED);
            rt.getClock().pause();
        }
        simulationService.pause(sessionId);
        s.setStatus(SessionStatus.PAUSED.name());
        s.setDurationSeconds(Views.round(rt.elapsedSeconds(), 2));
        sessionRepository.updateById(s);
        stateWriter.write(rt);
        publishStatus(sessionId, SessionStatus.PAUSED, null);
        return state(s);
    }

    public SessionStateVO resume(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        if (!SessionStatus.PAUSED.name().equals(s.getStatus())) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "only PAUSED sessions can be resumed (current " + s.getStatus() + ")");
        }
        requireDeviceFree(s.getSourceType(), s.getDeviceId(), s.getId());
        SessionRuntime rt = registry.getOrCreate(s);
        synchronized (rt.getIngestLock()) {
            rt.setStatus(SessionStatus.RUNNING);
            rt.getClock().start();
        }
        simulationService.resume(sessionId);
        s.setStatus(SessionStatus.RUNNING.name());
        sessionRepository.updateById(s);
        stateWriter.write(rt);
        publishStatus(sessionId, SessionStatus.RUNNING, null);
        return state(s);
    }

    public SessionStateVO finish(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.FINISHED || st == SessionStatus.CANCELLED) {
            throw new BizException(ErrorCode.SESSION_ALREADY_FINISHED, "session already " + st);
        }
        if (st == SessionStatus.CREATED) {
            throw new BizException(ErrorCode.SESSION_NOT_RUNNING, "session has not been started");
        }
        SessionStateVO vo = terminate(s, SessionStatus.FINISHED);
        if (s.getUserId() != null) {
            baselineService.refineAfterFinish(s.getUserId());
        }
        return vo;
    }

    public SessionStateVO cancel(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.FINISHED || st == SessionStatus.CANCELLED) {
            throw new BizException(ErrorCode.SESSION_ALREADY_FINISHED, "session already " + st);
        }
        return terminate(s, SessionStatus.CANCELLED);
    }

    /** Finish / cancel: stop simulation, flush inference, finalize files, store summary, close realtime state. */
    private SessionStateVO terminate(SessionEntity s, SessionStatus target) {
        Long id = s.getId();
        simulationService.stop(id);
        SessionRuntime rt = registry.get(id);
        double elapsed = s.getDurationSeconds() == null ? 0 : s.getDurationSeconds();
        long samples = s.getSampleCount() == null ? 0 : s.getSampleCount();
        if (rt != null) {
            synchronized (rt.getIngestLock()) {
                rt.setStatus(target);
                rt.getClock().pause();
                rt.setSimulationRunning(false);
            }
            if (target == SessionStatus.FINISHED) {
                dispatcher.awaitIdle(rt, 10_000);
            } else {
                dispatcher.clear(rt);
            }
            elapsed = rt.elapsedSeconds();
            samples = rt.sampleCount();
            registry.remove(id);
        }
        List<String> channels = SessionRuntimeRegistry.parseChannels(s.getChannels());
        if (samples == 0 && !channels.isEmpty()) {
            samples = storage.sampleCount(id, channels.get(0));
        }
        if (s.getStartTime() != null || samples > 0) {
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("sessionId", String.valueOf(id));
            meta.put("samplingRate", s.getSamplingRate());
            meta.put("channels", channels);
            meta.put("sampleCount", samples);
            meta.put("dataDurationSeconds", samples / (double) s.getSamplingRate());
            meta.put("virtualDurationSeconds", elapsed);
            meta.put("sourceType", s.getSourceType());
            meta.put("status", target.name());
            meta.put("finalizedAt", LocalDateTime.now(JacksonConfig.ZONE).toString());
            try {
                storage.finalizeSession(id, meta);
            } catch (Exception e) {
                log.warn("finalize storage failed for session {}: {}", id, e.getMessage());
            }
        }
        s.setStatus(target.name());
        s.setEndTime(LocalDateTime.now(JacksonConfig.ZONE));
        s.setDurationSeconds(Views.round(elapsed, 2));
        s.setSampleCount(samples);
        AnalysisSummaryVO summary = null;
        if (target == SessionStatus.FINISHED) {
            summary = summaryService.summarize(summaryService.windows(id), s.getDurationSeconds());
            s.setSummaryJson(json.toJson(summary));
        }
        sessionRepository.updateById(s);
        stateWriter.writeTerminal(id, target.name(), elapsed, samples);
        if (s.getDeviceId() != null) {
            deviceOnline.clearSession(s.getDeviceId());
        }
        publishStatus(id, target, summary);
        if (target == SessionStatus.FINISHED) {
            String name = s.getTitle() == null || s.getTitle().isBlank() ? "监测会话" : s.getTitle();
            notificationService.markSessionRead(s.getUserId(), id);
            notificationService.notify(s.getUserId(), NotificationService.SESSION_FINISHED, "INFO", "会话已结束",
                    name + "已结束，时长" + (elapsed < 60 ? "不到 1 分钟" : " " + Math.round(elapsed / 60.0) + " 分钟") + "，报告可以查看了。", id);
        }
        log.info("Session {}: {} (virtual {} s, {} samples)", target, id, Math.round(elapsed), samples);
        return state(s);
    }

    private void publishStatus(Long sessionId, SessionStatus status, Object summary) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", status.name());
        if (summary != null) {
            data.put("summary", summary);
        }
        publisher.publishSessionStatus(sessionId, data);
    }

    private SessionStateVO state(SessionEntity s) {
        SessionRuntime rt = registry.get(s.getId());
        return SessionStateVO.builder().sessionId(s.getId()).status(s.getStatus()).startTime(s.getStartTime())
                .endTime(s.getEndTime())
                .durationSeconds(rt != null ? Views.round(rt.elapsedSeconds(), 1) : s.getDurationSeconds())
                .build();
    }

    // ---------------------------------------------------------------- simulation (7.4.1)

    public Map<String, Object> startSimulation(Long sessionId, SimulationRequest req) {
        SessionEntity s = guard.session(sessionId);
        if (!SourceType.SIMULATION.name().equals(s.getSourceType())) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "simulation is only available for sourceType=SIMULATION sessions");
        }
        String profile = req == null || req.getProfile() == null ? SimulationProfile.PROLONGED_SITTING.name() : req.getProfile().toUpperCase();
        try {
            SimulationProfile.valueOf(profile);
        } catch (IllegalArgumentException e) {
            throw new BizException(ErrorCode.INVALID_PARAM, "profile must be PROLONGED_SITTING|RECOVERY|NORMAL");
        }
        double timeScale = req == null || req.getTimeScale() == null ? 1.0 : req.getTimeScale();
        if (timeScale <= 0 || timeScale > 1000) {
            throw new BizException(ErrorCode.INVALID_PARAM, "timeScale must be within (0, 1000]");
        }
        double startSecond = req == null || req.getStartSecond() == null ? 0 : Math.max(0, req.getStartSecond());
        int seed = req == null || req.getSeed() == null ? 42 : req.getSeed();

        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.FINISHED || st == SessionStatus.CANCELLED) {
            throw new BizException(ErrorCode.SESSION_ALREADY_FINISHED, "session already " + st);
        }
        if (st == SessionStatus.CREATED) {
            startInternal(s);
            s = guard.requireSession(sessionId);
        } else if (st == SessionStatus.ERROR) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "session is in ERROR");
        }
        SessionRuntime rt = registry.getOrCreate(s);
        rt.getClock().setScale(timeScale);
        rt.getClock().advanceTo(startSecond);
        rt.setSimulationRunning(true);
        rt.setSimulationProfile(profile);
        simulationService.start(sessionId, s.getSamplingRate(), profile, timeScale, startSecond, seed);
        if (SessionStatus.PAUSED.name().equals(s.getStatus())) {
            simulationService.pause(sessionId);
        }
        sessionRepository.lambdaUpdate().set(SessionEntity::getTimeScale, timeScale).eq(SessionEntity::getId, sessionId).update();
        stateWriter.write(rt);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sessionId", sessionId);
        out.put("running", true);
        out.put("timeScale", timeScale);
        out.put("profile", profile);
        out.put("startSecond", startSecond);
        out.put("seed", seed);
        out.put("status", s.getStatus());
        return out;
    }

    public Map<String, Object> stopSimulation(Long sessionId) {
        guard.session(sessionId);
        simulationService.stop(sessionId);
        SessionRuntime rt = registry.get(sessionId);
        if (rt != null) {
            rt.setSimulationRunning(false);
            rt.getClock().setScale(1.0);
            stateWriter.write(rt);
        }
        sessionRepository.lambdaUpdate().set(SessionEntity::getTimeScale, 1.0).eq(SessionEntity::getId, sessionId).update();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sessionId", sessionId);
        out.put("running", false);
        out.put("timeScale", 1.0);
        return out;
    }

    /** Current virtual elapsed second of a session (live if active). */
    public double currentElapsed(SessionEntity s) {
        SessionRuntime rt = registry.get(s.getId());
        if (rt != null) {
            return rt.elapsedSeconds();
        }
        return s.getDurationSeconds() == null ? 0 : s.getDurationSeconds();
    }

    /** Sessions with a planned duration finish on their own once the virtual clock reaches it. */
    @Scheduled(fixedDelay = 1000, initialDelay = 10_000)
    public void finishDueSessions() {
        List<SessionEntity> due;
        try {
            due = sessionRepository.lambdaQuery()
                    .eq(SessionEntity::getStatus, SessionStatus.RUNNING.name())
                    .isNotNull(SessionEntity::getPlannedDurationSeconds)
                    .list();
        } catch (Exception e) {
            return;
        }
        for (SessionEntity s : due) {
            SessionRuntime rt = registry.get(s.getId());
            if (rt == null || rt.elapsedSeconds() < s.getPlannedDurationSeconds()) continue;
            try {
                terminate(s, SessionStatus.FINISHED);
                if (s.getUserId() != null) {
                    baselineService.refineAfterFinish(s.getUserId());
                }
                log.info("Session {} reached its planned {} s and was finished", s.getId(), s.getPlannedDurationSeconds());
            } catch (Exception e) {
                log.warn("auto-finish failed for session {}: {}", s.getId(), e.getMessage());
            }
        }
    }

    /** After a restart no runtime exists: RUNNING sessions are paused so they can be resumed or finished. */
    @EventListener(ApplicationReadyEvent.class)
    public void recoverOrphans() {
        try {
            List<SessionEntity> orphans = sessionRepository.lambdaQuery()
                    .eq(SessionEntity::getStatus, SessionStatus.RUNNING.name()).list();
            List<Long> ids = new ArrayList<>();
            for (SessionEntity s : orphans) {
                if (registry.get(s.getId()) == null) {
                    sessionRepository.lambdaUpdate().set(SessionEntity::getStatus, SessionStatus.PAUSED.name())
                            .eq(SessionEntity::getId, s.getId()).update();
                    ids.add(s.getId());
                }
            }
            if (!ids.isEmpty()) {
                log.info("Paused {} session(s) left RUNNING by a previous run: {}", ids.size(), ids);
            }
        } catch (Exception e) {
            log.warn("orphan session recovery failed: {}", e.getMessage());
        }
    }
}
