package com.myoguard.application.realtime;

import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.risk.RiskModels.BaselineMetrics;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.BaselineEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.BaselineRepository;
import com.myoguard.integration.storage.SignalStorage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Holds runtimes of active sessions; can rebuild one from the database after a restart. */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionRuntimeRegistry {
    private final Map<Long, SessionRuntime> runtimes = new ConcurrentHashMap<>();
    private final MyoGuardProperties props;
    private final BaselineRepository baselineRepository;
    private final AnalysisResultRepository analysisRepository;
    private final SignalStorage storage;

    public static List<String> parseChannels(String csv) {
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    public SessionRuntime get(Long sessionId) {
        return runtimes.get(sessionId);
    }

    public Collection<SessionRuntime> all() {
        return runtimes.values();
    }

    public SessionRuntime remove(Long sessionId) {
        return runtimes.remove(sessionId);
    }

    /** Returns the runtime of a session, creating it (and restoring counters from DB/storage) if needed. */
    public SessionRuntime getOrCreate(SessionEntity s) {
        return runtimes.computeIfAbsent(s.getId(), id -> build(s, false));
    }

    /** Separate runtime for offline analysis (file import); not registered. */
    public SessionRuntime offline(SessionEntity s) {
        return build(s, true);
    }

    private SessionRuntime build(SessionEntity s, boolean offline) {
        List<String> channels = parseChannels(s.getChannels());
        long existingSamples = offline ? 0 : storage.sampleCount(s.getId(), channels.get(0));
        int startWindow = 0;
        if (!offline) {
            AnalysisResultEntity last = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, s.getId())
                    .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 1").one();
            if (last != null) {
                startWindow = last.getWindowIndex() + 1;
            }
        }
        double initialVirtual = offline ? 0 : (s.getDurationSeconds() == null ? 0 : s.getDurationSeconds());
        SessionRuntime rt = new SessionRuntime(s.getId(), s.getUserId(), s.getDeviceId(), s.getSamplingRate(), channels,
                s.getSourceType(), offline, initialVirtual, 1.0, existingSamples, startWindow,
                props.getRealtime().getWindowSeconds(), props.getRealtime().getStepSeconds());
        rt.setStatus(SessionStatus.valueOf(s.getStatus()));
        rt.setBaseline(loadBaseline(s.getUserId()));
        if (!offline) {
            storage.open(s.getId(), channels, s.getSamplingRate());
            log.info("Session runtime created: session={} samplingRate={} channels={} existingSamples={}",
                    s.getId(), s.getSamplingRate(), channels, existingSamples);
        }
        return rt;
    }

    public BaselineMetrics loadBaseline(Long userId) {
        if (userId == null) {
            return null;
        }
        BaselineEntity b = baselineRepository.lambdaQuery().eq(BaselineEntity::getUserId, userId)
                .orderByDesc(BaselineEntity::getVersion).last("LIMIT 1").one();
        if (b == null) {
            return null;
        }
        return new BaselineMetrics(b.getRms(), b.getMdf(), b.getMultiPeakRatio(), b.getSymmetryIndex(), b.getFatigueProbability());
    }

    /** Refreshes the cached baseline of every active session of a user (after baseline rebuild). */
    public void refreshBaseline(Long userId) {
        BaselineMetrics m = loadBaseline(userId);
        for (SessionRuntime rt : runtimes.values()) {
            if (userId.equals(rt.getUserId())) {
                rt.setBaseline(m);
            }
        }
    }
}
