package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.JacksonConfig;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.InterventionStatus;
import com.myoguard.domain.enums.SimulationProfile;
import com.myoguard.dto.InterventionRequest;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.BaselineEntity;
import com.myoguard.entity.InterventionEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.InterventionRepository;
import com.myoguard.vo.InterventionComparisonVO;
import com.myoguard.vo.InterventionVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Interventions (contract section 15). Starting an intervention (the user stands up) restarts the
 * continuous-sitting counter of the running session; for simulated sessions the generator switches to the
 * RECOVERY profile. Completing one that was never started does the same.
 * Comparison: "before" = mean of good windows in the 60 virtual s before start; "after" = mean of good
 * windows in the 60 virtual s after completion (falls back to the latest windows after start).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class InterventionService {
    private static final double COMPARE_WINDOW_SECONDS = 60;

    private final InterventionRepository interventionRepository;
    private final AnalysisResultRepository analysisRepository;
    private final SessionRuntimeRegistry registry;
    private final SimulationService simulationService;
    private final BaselineService baselineService;
    private final AccessGuard guard;
    private final MyoGuardProperties props;

    public static InterventionVO toVO(InterventionEntity i) {
        return InterventionVO.builder().interventionId(i.getId()).sessionId(i.getSessionId()).riskEventId(i.getRiskEventId())
                .type(i.getType()).title(i.getTitle()).content(i.getContent()).durationMinutes(i.getDurationMinutes())
                .status(i.getStatus()).source(i.getSource()).createdElapsedSecond(i.getCreatedElapsedSecond())
                .startedElapsedSecond(i.getStartedElapsedSecond()).completedElapsedSecond(i.getCompletedElapsedSecond())
                .startedAt(i.getStartedAt()).completedAt(i.getCompletedAt()).createdAt(i.getCreatedAt()).build();
    }

    private double elapsedOf(SessionEntity s) {
        SessionRuntime rt = registry.get(s.getId());
        if (rt != null) {
            return rt.elapsedSeconds();
        }
        AnalysisResultEntity last = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, s.getId())
                .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 1").one();
        if (last != null && last.getElapsedSecond() != null) {
            return last.getElapsedSecond();
        }
        return s.getDurationSeconds() == null ? 0 : s.getDurationSeconds();
    }

    public InterventionVO create(Long sessionId, InterventionRequest req) {
        var u = guard.requirePrivileged();
        SessionEntity s = guard.session(sessionId);
        InterventionEntity i = new InterventionEntity();
        i.setSessionId(sessionId);
        i.setUserId(s.getUserId());
        i.setType(req.getType().toUpperCase());
        i.setTitle(req.getTitle());
        i.setContent(req.getContent());
        i.setDurationMinutes(req.getDurationMinutes() == null ? 5 : req.getDurationMinutes());
        i.setStatus(InterventionStatus.SUGGESTED.name());
        i.setSource("MANUAL");
        i.setCreatedBy(u.userId());
        i.setCreatedElapsedSecond(Views.round(elapsedOf(s), 2));
        interventionRepository.save(i);
        return toVO(i);
    }

    public List<InterventionVO> list(Long sessionId) {
        guard.session(sessionId);
        return interventionRepository.lambdaQuery().eq(InterventionEntity::getSessionId, sessionId)
                .orderByAsc(InterventionEntity::getCreatedAt).list().stream().map(InterventionService::toVO).toList();
    }

    private InterventionEntity require(Long id) {
        InterventionEntity i = interventionRepository.getById(id);
        if (i == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "intervention " + id + " not found");
        }
        return i;
    }

    public InterventionVO start(Long id) {
        InterventionEntity i = require(id);
        SessionEntity s = guard.session(i.getSessionId());
        if (InterventionStatus.IN_PROGRESS.name().equals(i.getStatus())) {
            return toVO(i);
        }
        if (!InterventionStatus.SUGGESTED.name().equals(i.getStatus())) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "intervention is " + i.getStatus());
        }
        double now = elapsedOf(s);
        i.setStatus(InterventionStatus.IN_PROGRESS.name());
        i.setStartedAt(LocalDateTime.now(JacksonConfig.ZONE));
        i.setStartedElapsedSecond(Views.round(now, 2));
        interventionRepository.updateById(i);
        beginRecovery(s, now);
        return toVO(i);
    }

    /** The user has stood up: sitting time and the HIGH streak reset, and a simulated session starts recovering. */
    private void beginRecovery(SessionEntity s, double now) {
        SessionRuntime rt = registry.get(s.getId());
        if (rt == null) {
            return;
        }
        rt.setSittingResetSecond(now);
        rt.setConsecutiveHigh(0);
        if (props.getSimulation().isSwitchToRecoveryOnIntervention() && simulationService.isRunning(s.getId())
                && SimulationProfile.PROLONGED_SITTING.name().equals(simulationService.profile(s.getId()))) {
            simulationService.switchProfile(s.getId(), SimulationProfile.RECOVERY.name(), 0);
        }
    }

    public InterventionVO complete(Long id) {
        InterventionEntity i = require(id);
        SessionEntity s = guard.session(i.getSessionId());
        if (InterventionStatus.COMPLETED.name().equals(i.getStatus())) {
            return toVO(i);
        }
        if (InterventionStatus.CANCELLED.name().equals(i.getStatus())) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "intervention is CANCELLED");
        }
        double now = elapsedOf(s);
        LocalDateTime t = LocalDateTime.now(JacksonConfig.ZONE);
        boolean started = i.getStartedElapsedSecond() != null;
        if (!started) {
            i.setStartedElapsedSecond(Views.round(now, 2));
            i.setStartedAt(t);
        }
        i.setStatus(InterventionStatus.COMPLETED.name());
        i.setCompletedAt(t);
        i.setCompletedElapsedSecond(Views.round(now, 2));
        interventionRepository.updateById(i);
        if (!started) {
            beginRecovery(s, now);
        }
        return toVO(i);
    }

    public InterventionComparisonVO comparison(Long id) {
        InterventionEntity i = require(id);
        SessionEntity s = guard.session(i.getSessionId());
        double startRef = i.getStartedElapsedSecond() != null ? i.getStartedElapsedSecond()
                : (i.getCreatedElapsedSecond() == null ? 0 : i.getCreatedElapsedSecond());
        List<AnalysisResultEntity> before = goodWindows(s.getId(), startRef - COMPARE_WINDOW_SECONDS, startRef);
        List<AnalysisResultEntity> after = List.of();
        String afterSource = "NONE";
        if (i.getCompletedElapsedSecond() != null) {
            double c = i.getCompletedElapsedSecond();
            after = goodWindows(s.getId(), c, c + COMPARE_WINDOW_SECONDS);
            afterSource = "AFTER_COMPLETION_60S";
        }
        if (after.isEmpty()) {
            after = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, s.getId())
                    .gt(AnalysisResultEntity::getElapsedSecond, startRef)
                    .and(w -> w.eq(AnalysisResultEntity::getLowConfidence, false).or().isNull(AnalysisResultEntity::getLowConfidence))
                    .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 10").list();
            afterSource = after.isEmpty() ? "NONE" : "LATEST_AVAILABLE";
        }
        Double refRms = referenceRms(s);
        Map<String, Object> b = side(before, refRms);
        Map<String, Object> a = side(after, refRms);
        Map<String, Object> imp = new LinkedHashMap<>();
        imp.put("riskScore", diff(a.get("riskScore"), b.get("riskScore"), 1));
        imp.put("fatigueProbability", diff(a.get("fatigueProbability"), b.get("fatigueProbability"), 4));
        imp.put("rmsChangePercent", diff(a.get("rmsChangePercent"), b.get("rmsChangePercent"), 1));
        imp.put("symmetryIndex", diff(a.get("symmetryIndex"), b.get("symmetryIndex"), 4));
        imp.put("mdf", diff(a.get("mdf"), b.get("mdf"), 3));
        imp.put("multiPeakRatio", diff(a.get("multiPeakRatio"), b.get("multiPeakRatio"), 4));
        return InterventionComparisonVO.builder().interventionId(id).before(b).after(a).improvement(imp)
                .beforeWindows(before.size()).afterWindows(after.size()).afterSource(afterSource).build();
    }

    private List<AnalysisResultEntity> goodWindows(Long sessionId, double from, double to) {
        return analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .ge(AnalysisResultEntity::getElapsedSecond, from).le(AnalysisResultEntity::getElapsedSecond, to)
                .and(w -> w.eq(AnalysisResultEntity::getLowConfidence, false).or().isNull(AnalysisResultEntity::getLowConfidence))
                .orderByAsc(AnalysisResultEntity::getWindowIndex).list();
    }

    /** RMS reference for rmsChangePercent: personal baseline RMS, else mean RMS of the session's first 10 windows. */
    private Double referenceRms(SessionEntity s) {
        BaselineEntity b = s.getUserId() == null ? null : baselineService.latest(s.getUserId());
        if (b != null && b.getRms() != null) {
            return b.getRms();
        }
        List<AnalysisResultEntity> first = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, s.getId())
                .orderByAsc(AnalysisResultEntity::getWindowIndex).last("LIMIT 10").list();
        return SessionSummaryService.avg(first, AnalysisResultEntity::getRms);
    }

    private Map<String, Object> side(List<AnalysisResultEntity> w, Double refRms) {
        Map<String, Object> m = new LinkedHashMap<>();
        Double rms = SessionSummaryService.avg(w, AnalysisResultEntity::getRms);
        m.put("riskScore", Views.round(SessionSummaryService.avg(w, AnalysisResultEntity::getRiskScore), 1));
        m.put("fatigueProbability", Views.round(SessionSummaryService.avg(w, AnalysisResultEntity::getFatigueProbability), 4));
        m.put("rmsChangePercent", BaselineService.pct(rms, refRms));
        m.put("symmetryIndex", Views.round(SessionSummaryService.avg(w, AnalysisResultEntity::getSymmetryIndex), 4));
        m.put("mdf", Views.round(SessionSummaryService.avg(w, AnalysisResultEntity::getMdf), 3));
        m.put("multiPeakRatio", Views.round(SessionSummaryService.avg(w, AnalysisResultEntity::getMultiPeakRatio), 4));
        m.put("rms", Views.round(rms, 5));
        return m;
    }

    private static Double diff(Object after, Object before, int digits) {
        if (after instanceof Number a && before instanceof Number b) {
            return Views.round(a.doubleValue() - b.doubleValue(), digits);
        }
        return null;
    }
}
