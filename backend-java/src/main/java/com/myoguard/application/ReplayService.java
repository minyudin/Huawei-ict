package com.myoguard.application;

import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.support.SFunction;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Signals;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.ReplayStatus;
import com.myoguard.dto.ReplayRequest;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.infrastructure.redis.SessionCacheService;
import com.myoguard.integration.storage.SignalStorage;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.vo.ReplayVO;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Experiment replay (contract section 17). Reads stored raw files and stored analysis results and pushes
 * REPLAY_FRAME messages on the session WebSocket every 200 ms of wall time. Each frame covers
 * speed × 0.2 s of data, down-sampled to ~50 points per channel, plus the analysis result nearest to
 * positionSecond (data time, seconds from the beginning of the recording).
 */
@Slf4j
@Service
public class ReplayService {
    private static final Set<Integer> SPEEDS = Set.of(1, 5, 20, 50);
    private static final long TERMINAL_TTL_MS = 10 * 60 * 1000L;

    private final ScheduledExecutorService scheduler;
    private final Map<Long, ReplayTask> tasks = new ConcurrentHashMap<>();
    private final AccessGuard guard;
    private final SignalStorage storage;
    private final AnalysisResultRepository analysisRepository;
    private final RealtimePublisher publisher;
    private final SessionCacheService cache;
    private final int intervalMs;
    private final int pointsPerChannel;

    public ReplayService(AccessGuard guard, SignalStorage storage, AnalysisResultRepository analysisRepository,
                         RealtimePublisher publisher, SessionCacheService cache, MyoGuardProperties props) {
        this.guard = guard;
        this.storage = storage;
        this.analysisRepository = analysisRepository;
        this.publisher = publisher;
        this.cache = cache;
        this.intervalMs = props.getReplay().getFrameIntervalMs();
        this.pointsPerChannel = props.getReplay().getPointsPerChannel();
        AtomicInteger n = new AtomicInteger();
        this.scheduler = Executors.newScheduledThreadPool(2, r -> {
            Thread t = new Thread(r, "replay-" + n.incrementAndGet());
            t.setDaemon(true);
            return t;
        });
    }

    record Point(long windowEndMs, Double elapsedSecond, Double probability, Double risk, String level, String stage, String label) {
    }

    /** REPLAY_FRAME payload (contract 22.10). */
    public record ReplayFrame(Long replayId, int speed, double positionSecond, double durationSeconds, String status,
                              double samplingRate, Map<String, float[]> channels, Double fatigueProbability,
                              Double riskScore, String riskLevel, String stage, String label, Double elapsedSecond) {
    }

    static final class ReplayTask {
        final Long replayId;
        final Long sessionId;
        final Long ownerUserId;
        final int samplingRate;
        final List<String> channels;
        final double durationSeconds;
        final List<Point> points;
        volatile int speed;
        volatile double position;
        volatile ReplayStatus status = ReplayStatus.RUNNING;
        volatile ScheduledFuture<?> future;
        volatile long endedAtMs;

        ReplayTask(Long replayId, Long sessionId, Long ownerUserId, int samplingRate, List<String> channels,
                   double durationSeconds, List<Point> points, int speed, double position) {
            this.replayId = replayId;
            this.sessionId = sessionId;
            this.ownerUserId = ownerUserId;
            this.samplingRate = samplingRate;
            this.channels = channels;
            this.durationSeconds = durationSeconds;
            this.points = points;
            this.speed = speed;
            this.position = position;
        }
    }

    private static int validSpeed(Integer speed) {
        int s = speed == null ? 1 : speed;
        if (!SPEEDS.contains(s)) {
            throw new BizException(ErrorCode.INVALID_PARAM, "speed must be one of 1, 5, 20, 50");
        }
        return s;
    }

    /** Drops tasks that ended (STOPPED / FINISHED) more than {@code TERMINAL_TTL_MS} ago, so the map cannot grow forever. */
    private void purgeTerminal() {
        long now = System.currentTimeMillis();
        tasks.values().removeIf(t -> (t.status == ReplayStatus.STOPPED || t.status == ReplayStatus.FINISHED)
                && t.endedAtMs > 0 && now - t.endedAtMs > TERMINAL_TTL_MS);
    }

    private static void markEnded(ReplayTask t, ReplayStatus status) {
        t.status = status;
        t.endedAtMs = System.currentTimeMillis();
    }

    public ReplayVO create(Long sessionId, ReplayRequest req) {
        purgeTerminal();
        SessionEntity s = guard.session(sessionId);
        List<String> channels = SessionRuntimeRegistry.parseChannels(s.getChannels());
        long samples = storage.sampleCount(sessionId, channels.get(0));
        if (samples == 0) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "session has no stored raw EMG data to replay");
        }
        int speed = validSpeed(req == null ? null : req.getSpeed());
        double duration = samples / (double) s.getSamplingRate();
        double start = req == null || req.getStartSecond() == null ? 0 : req.getStartSecond();
        if (start < 0 || start >= duration) {
            throw new BizException(ErrorCode.INVALID_PARAM, String.format("startSecond must be within [0, %.1f)", duration));
        }
        List<Point> points = analysisRepository.lambdaQuery().select(AnalysisResultEntity::getWindowEndMs,
                AnalysisResultEntity::getElapsedSecond, AnalysisResultEntity::getFatigueProbability, AnalysisResultEntity::getRiskScore,
                AnalysisResultEntity::getRiskLevel, AnalysisResultEntity::getStage, AnalysisResultEntity::getLabel,
                AnalysisResultEntity::getWindowIndex).eq(AnalysisResultEntity::getSessionId, sessionId)
                .orderByAsc(AnalysisResultEntity::getWindowEndMs).list().stream()
                .map(a -> new Point(Views.nz(a.getWindowEndMs()), a.getElapsedSecond(), a.getFatigueProbability(), a.getRiskScore(),
                        a.getRiskLevel(), a.getStage(), a.getLabel())).toList();
        ReplayTask t = new ReplayTask(IdWorker.getId(), sessionId, guard.user().userId(), s.getSamplingRate(), channels,
                duration, points, speed, start);
        tasks.put(t.replayId, t);
        t.future = scheduler.scheduleAtFixedRate(() -> tick(t), 0, intervalMs, TimeUnit.MILLISECONDS);
        saveState(t);
        log.info("Replay {} started for session {} at {}x from {}s ({}s of data, {} analysis points)",
                t.replayId, sessionId, speed, start, Math.round(duration), points.size());
        return vo(t);
    }

    private ReplayTask require(Long replayId) {
        ReplayTask t = tasks.get(replayId);
        if (t == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "replay " + replayId + " not found");
        }
        guard.session(t.sessionId);
        return t;
    }

    public ReplayVO get(Long replayId) {
        return vo(require(replayId));
    }

    public ReplayVO pause(Long replayId) {
        ReplayTask t = require(replayId);
        if (t.status == ReplayStatus.RUNNING) {
            t.status = ReplayStatus.PAUSED;
            saveState(t);
            publisher.publishReplayFrame(t.sessionId, frame(t, Map.of(), t.samplingRate));
        }
        return vo(t);
    }

    public ReplayVO resume(Long replayId) {
        ReplayTask t = require(replayId);
        if (t.status == ReplayStatus.PAUSED) {
            t.status = ReplayStatus.RUNNING;
            saveState(t);
        } else if (t.status != ReplayStatus.RUNNING) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "replay is " + t.status);
        }
        return vo(t);
    }

    public ReplayVO stop(Long replayId) {
        ReplayTask t = require(replayId);
        if (t.status == ReplayStatus.RUNNING || t.status == ReplayStatus.PAUSED) {
            markEnded(t, ReplayStatus.STOPPED);
            if (t.future != null) t.future.cancel(false);
            saveState(t);
            publisher.publishReplayFrame(t.sessionId, frame(t, Map.of(), t.samplingRate));
        }
        return vo(t);
    }

    public ReplayVO seek(Long replayId, double second) {
        ReplayTask t = require(replayId);
        if (second < 0 || second >= t.durationSeconds) {
            throw new BizException(ErrorCode.INVALID_PARAM, String.format("second must be within [0, %.1f)", t.durationSeconds));
        }
        t.position = second;
        if (t.status == ReplayStatus.FINISHED) {
            t.status = ReplayStatus.PAUSED;
            t.endedAtMs = 0;
            t.future = scheduler.scheduleAtFixedRate(() -> tick(t), 0, intervalMs, TimeUnit.MILLISECONDS);
        }
        saveState(t);
        return vo(t);
    }

    public ReplayVO speed(Long replayId, Integer speed) {
        ReplayTask t = require(replayId);
        t.speed = validSpeed(speed);
        saveState(t);
        return vo(t);
    }

    private void tick(ReplayTask t) {
        try {
            if (t.status != ReplayStatus.RUNNING) {
                return;
            }
            double span = t.speed * intervalMs / 1000.0;
            double pos = t.position;
            long startSample = Math.round(pos * t.samplingRate);
            int count = (int) Math.round(span * t.samplingRate);
            int factor = Math.max(1, count / Math.max(1, pointsPerChannel));
            Map<String, float[]> channels = new LinkedHashMap<>();
            for (String ch : t.channels) {
                channels.put(ch, Signals.decimate(storage.read(t.sessionId, ch, startSample, count), factor));
            }
            double next = pos + span;
            if (next >= t.durationSeconds) {
                t.position = t.durationSeconds;
                markEnded(t, ReplayStatus.FINISHED);
                if (t.future != null) t.future.cancel(false);
                saveState(t);
            } else {
                t.position = next;
            }
            ReplayFrame f = frame(t, channels, t.samplingRate / (double) factor);
            publisher.publishReplayFrame(t.sessionId, new ReplayFrame(f.replayId(), f.speed(), Views.round(pos, 3), f.durationSeconds(),
                    t.status.name(), f.samplingRate(), channels, f.fatigueProbability(), f.riskScore(), f.riskLevel(), f.stage(),
                    f.label(), f.elapsedSecond()));
        } catch (Exception e) {
            log.warn("replay {} tick failed: {}", t.replayId, e.toString());
        }
    }

    private ReplayFrame frame(ReplayTask t, Map<String, float[]> channels, double fs) {
        Point p = nearest(t.points, (long) (t.position * 1000));
        return new ReplayFrame(t.replayId, t.speed, Views.round(t.position, 3), Views.round(t.durationSeconds, 3), t.status.name(),
                fs, channels, p == null ? null : p.probability(), p == null ? null : p.risk(), p == null ? null : p.level(),
                p == null ? null : p.stage(), p == null ? null : p.label(), p == null ? null : p.elapsedSecond());
    }

    static Point nearest(List<Point> points, long ms) {
        if (points.isEmpty()) {
            return null;
        }
        int lo = 0, hi = points.size() - 1;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (points.get(mid).windowEndMs() < ms) lo = mid + 1;
            else hi = mid;
        }
        if (lo > 0 && Math.abs(points.get(lo - 1).windowEndMs() - ms) <= Math.abs(points.get(lo).windowEndMs() - ms)) {
            return points.get(lo - 1);
        }
        return points.get(lo);
    }

    private void saveState(ReplayTask t) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("replayId", String.valueOf(t.replayId));
        m.put("sessionId", String.valueOf(t.sessionId));
        m.put("speed", t.speed);
        m.put("status", t.status.name());
        m.put("positionSecond", Views.round(t.position, 3));
        m.put("durationSeconds", Views.round(t.durationSeconds, 3));
        m.put("updatedAt", System.currentTimeMillis());
        cache.saveReplayState(t.replayId, m);
    }

    private ReplayVO vo(ReplayTask t) {
        return ReplayVO.builder().replayId(t.replayId).sessionId(t.sessionId).speed(t.speed).status(t.status.name())
                .positionSecond(Views.round(t.position, 3)).durationSeconds(Views.round(t.durationSeconds, 3)).build();
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
    }
}
