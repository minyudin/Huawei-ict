package com.myoguard.application;

import com.baomidou.mybatisplus.core.toolkit.support.SFunction;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.common.PageResult;
import com.myoguard.config.JacksonConfig;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.RiskEventEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.SignalQualityEntity;
import com.myoguard.infrastructure.redis.RealtimeStateService;
import com.myoguard.application.realtime.SessionStateWriter;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.RiskEventRepository;
import com.myoguard.repository.SignalQualityRepository;
import com.myoguard.vo.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.time.LocalDateTime;
import java.util.*;

/** Read side of the realtime pipeline: realtime state, analysis, signal quality, fatigue timeline, risk. */
@Service
@RequiredArgsConstructor
public class MonitoringQueryService {
    private static final int MAX_TIMELINE_POINTS = 3000;
    private final AccessGuard guard;
    private final SessionRuntimeRegistry registry;
    private final RealtimeStateService realtimeState;
    private final SessionStateWriter stateWriter;
    private final AnalysisResultRepository analysisRepository;
    private final SignalQualityRepository signalQualityRepository;
    private final RiskEventRepository riskEventRepository;
    private final SessionSummaryService summaryService;
    private final SimulationService simulationService;
    private final JsonCodec json;

    // ---------------------------------------------------------------- realtime (9.1)

    @SuppressWarnings("unchecked")
    public RealtimeVO realtime(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        SessionRuntime rt = registry.get(sessionId);
        Map<String, Object> state = stateWriter.read(sessionId);
        Map<String, Object> ai = realtimeState.getLatestAi(sessionId);
        Map<String, Object> risk = realtimeState.getLatestRisk(sessionId);
        Map<String, Object> sqi = realtimeState.getLatestSqi(sessionId);
        AnalysisResultEntity last = null;
        if (ai == null) {
            last = latestEntity(sessionId);
        }
        RealtimeVO.RealtimeVOBuilder b = RealtimeVO.builder().sessionId(sessionId);
        if (rt != null) {
            b.status(rt.getStatus().name()).elapsedSeconds(Views.round(rt.elapsedSeconds(), 1))
                    .timeScale(rt.getClock().scale()).simulationRunning(simulationService.isRunning(sessionId))
                    .simulationProfile(simulationService.profile(sessionId))
                    .aiAvailable(rt.isAiAvailable()).aiMessage(rt.getLastAiError()).sampleCount(rt.sampleCount());
        } else {
            b.status(s.getStatus()).elapsedSeconds(s.getDurationSeconds()).timeScale(s.getTimeScale())
                    .simulationRunning(false).sampleCount(s.getSampleCount() == null ? 0 : s.getSampleCount());
            if (state != null && state.get("aiAvailable") instanceof Boolean av) {
                b.aiAvailable(av);
            }
        }
        if (ai != null) {
            b.fatigueProbability(num(ai.get("fatigueProbability"))).fatigueLabel((String) ai.get("label"))
                    .stage((String) ai.get("stage"))
                    .features(ai.get("features") instanceof Map<?, ?> m ? (Map<String, Object>) m : null)
                    .lastUpdate(ai.get("timestamp") instanceof Number n ? n.longValue() : 0);
        } else if (last != null) {
            b.fatigueProbability(last.getFatigueProbability()).fatigueLabel(last.getLabel()).stage(last.getStage())
                    .features(Views.realtimeFeatures(last)).lastUpdate(Views.nz(last.getTimestampMs()));
        }
        if (risk != null) {
            b.riskScore(num(risk.get("riskScore"))).riskLevel((String) risk.get("riskLevel"));
        } else if (last != null) {
            b.riskScore(last.getRiskScore()).riskLevel(last.getRiskLevel());
        } else {
            b.riskScore(s.getLatestRiskScore()).riskLevel(s.getLatestRiskLevel());
        }
        if (sqi != null) {
            b.signalQuality(num(sqi.get("sqi")));
        } else if (last != null) {
            b.signalQuality(last.getSqi());
        }
        return b.build();
    }

    private static Double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : null;
    }

    private AnalysisResultEntity latestEntity(Long sessionId) {
        return analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 1").one();
    }

    // ---------------------------------------------------------------- analysis (10.x)

    public PageResult<AnalysisVO> analysis(Long sessionId, String startTime, String endTime, long page, long pageSize) {
        guard.session(sessionId);
        Long start = parseTime(startTime);
        Long end = parseTime(endTime);
        Page<AnalysisResultEntity> p = analysisRepository.lambdaQuery()
                .eq(AnalysisResultEntity::getSessionId, sessionId)
                .ge(start != null, AnalysisResultEntity::getTimestampMs, start)
                .le(end != null, AnalysisResultEntity::getTimestampMs, end)
                .orderByAsc(AnalysisResultEntity::getWindowIndex)
                .page(new Page<>(Math.max(1, page), Math.min(1000, Math.max(1, pageSize))));
        return PageResult.of(p, a -> Views.analysis(a, json));
    }

    /** Accepts epoch milliseconds or ISO-8601 (with or without offset). */
    static Long parseTime(String v) {
        if (v == null || v.isBlank()) {
            return null;
        }
        String t = v.trim();
        try {
            return Long.parseLong(t);
        } catch (NumberFormatException ignore) {
            // fall through
        }
        try {
            return OffsetDateTime.parse(t).toInstant().toEpochMilli();
        } catch (Exception ignore) {
            // fall through
        }
        try {
            return LocalDateTime.parse(t.replace(' ', 'T')).atZone(JacksonConfig.ZONE).toInstant().toEpochMilli();
        } catch (Exception e) {
            throw new BizException(ErrorCode.INVALID_PARAM, "invalid time: " + v);
        }
    }

    public AnalysisVO latestAnalysis(Long sessionId) {
        guard.session(sessionId);
        AnalysisResultEntity a = latestEntity(sessionId);
        return a == null ? null : Views.analysis(a, json);
    }

    public AnalysisSummaryVO summary(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        if (s.getSummaryJson() != null && registry.get(sessionId) == null && !"RUNNING".equals(s.getStatus())) {
            AnalysisSummaryVO cached = json.fromJson(s.getSummaryJson(), AnalysisSummaryVO.class);
            if (cached != null) {
                return cached;
            }
        }
        SessionRuntime rt = registry.get(sessionId);
        return summaryService.summarize(summaryService.windows(sessionId),
                rt != null ? rt.elapsedSeconds() : s.getDurationSeconds());
    }

    // ---------------------------------------------------------------- signal quality (11.x)

    public SignalQualityVO latestSignalQuality(Long sessionId) {
        guard.session(sessionId);
        SignalQualityEntity q = signalQualityRepository.lambdaQuery().eq(SignalQualityEntity::getSessionId, sessionId)
                .orderByDesc(SignalQualityEntity::getWindowIndex).last("LIMIT 1").one();
        return q == null ? null : Views.signalQuality(q, json);
    }

    public Map<String, Object> signalQualityTimeline(Long sessionId) {
        guard.session(sessionId);
        List<SignalQualityEntity> all = signalQualityRepository.lambdaQuery()
                .eq(SignalQualityEntity::getSessionId, sessionId).orderByAsc(SignalQualityEntity::getWindowIndex).list();
        List<SignalQualityVO> points = thin(all).stream().map(q -> Views.signalQuality(q, json)).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", all.size());
        out.put("lowConfidenceWindows", all.stream().filter(q -> Boolean.TRUE.equals(q.getLowConfidence())).count());
        out.put("averageSqi", Views.round(all.stream().filter(q -> q.getSqi() != null).mapToDouble(SignalQualityEntity::getSqi).average().orElse(Double.NaN), 1));
        out.put("points", points);
        return out;
    }

    private static <T> List<T> thin(List<T> all) {
        if (all.size() <= MAX_TIMELINE_POINTS) {
            return all;
        }
        int step = (int) Math.ceil(all.size() / (double) MAX_TIMELINE_POINTS);
        List<T> out = new ArrayList<>();
        for (int i = 0; i < all.size(); i += step) {
            out.add(all.get(i));
        }
        if (!out.get(out.size() - 1).equals(all.get(all.size() - 1))) {
            out.add(all.get(all.size() - 1));
        }
        return out;
    }

    // ---------------------------------------------------------------- fatigue timeline (13.1)

    public Map<String, Object> fatigueTimeline(Long sessionId) {
        guard.session(sessionId);
        List<AnalysisResultEntity> all = selectTimeline(sessionId);
        List<FatiguePointVO> points = thin(all).stream().map(a -> FatiguePointVO.builder()
                .timestamp(Views.nz(a.getTimestampMs())).elapsedSecond(a.getElapsedSecond()).stage(a.getStage())
                .fatigueProbability(a.getFatigueProbability()).riskScore(a.getRiskScore()).riskLevel(a.getRiskLevel())
                .label(a.getLabel()).lowConfidence(Boolean.TRUE.equals(a.getLowConfidence())).build()).toList();
        Map<String, Object> stageSeconds = new LinkedHashMap<>();
        for (String st : List.of("NORMAL", "STABLE", "MILD_FATIGUE", "FATIGUE_ACCUMULATION", "HIGH_RISK", "RECOVERY")) {
            stageSeconds.put(st, all.stream().filter(a -> st.equals(a.getStage())).count());
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("points", points);
        out.put("stageWindowCounts", stageSeconds);
        out.put("currentStage", all.isEmpty() ? null : all.get(all.size() - 1).getStage());
        return out;
    }

    private List<AnalysisResultEntity> selectTimeline(Long sessionId) {
        return analysisRepository.lambdaQuery().select(AnalysisResultEntity::getId, AnalysisResultEntity::getWindowIndex,
                AnalysisResultEntity::getTimestampMs, AnalysisResultEntity::getElapsedSecond, AnalysisResultEntity::getStage,
                AnalysisResultEntity::getFatigueProbability, AnalysisResultEntity::getRiskScore, AnalysisResultEntity::getRiskLevel,
                AnalysisResultEntity::getLabel, AnalysisResultEntity::getLowConfidence).eq(AnalysisResultEntity::getSessionId, sessionId)
                .orderByAsc(AnalysisResultEntity::getWindowIndex).list();
    }

    // ---------------------------------------------------------------- risk (14.x)

    @SuppressWarnings("unchecked")
    public RiskVO latestRisk(Long sessionId) {
        guard.session(sessionId);
        Map<String, Object> r = realtimeState.getLatestRisk(sessionId);
        if (r != null) {
            return RiskVO.builder().riskScore(num(r.get("riskScore"))).riskLevel((String) r.get("riskLevel"))
                    .timestamp(r.get("timestamp") instanceof Number n ? n.longValue() : 0)
                    .elapsedSecond(num(r.get("elapsedSecond")))
                    .factors(r.get("factors") instanceof List<?> l ? (List<Map<String, Object>>) l : List.of())
                    .reasons(r.get("reasons") instanceof List<?> l ? (List<String>) l : List.of())
                    .baselineDeviation(num(r.get("baselineDeviation")))
                    .stage((String) r.get("stage"))
                    .lowConfidence(Boolean.TRUE.equals(r.get("lowConfidence"))).build();
        }
        AnalysisResultEntity a = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .isNotNull(AnalysisResultEntity::getRiskScore).orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 1").one();
        if (a == null) {
            return null;
        }
        return RiskVO.builder().riskScore(a.getRiskScore()).riskLevel(a.getRiskLevel()).timestamp(Views.nz(a.getTimestampMs()))
                .elapsedSecond(a.getElapsedSecond()).stage(a.getStage()).lowConfidence(Boolean.TRUE.equals(a.getLowConfidence()))
                .factors(json.fromJson(a.getRiskFactorsJson(), new TypeReference<List<Map<String, Object>>>() {
                })).reasons(List.of()).build();
    }

    public Map<String, Object> riskTimeline(Long sessionId) {
        guard.session(sessionId);
        List<AnalysisResultEntity> all = selectTimeline(sessionId);
        List<Map<String, Object>> points = new ArrayList<>();
        for (AnalysisResultEntity a : thin(all)) {
            if (a.getRiskScore() == null) continue;
            points.add(riskPoint(a));
        }
        List<RiskEventVO> events = riskEvents(sessionId, false);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("points", points);
        out.put("events", events);
        return out;
    }

    private Map<String, Object> riskPoint(AnalysisResultEntity a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("timestamp", com.myoguard.common.EpochMs.of(a.getTimestampMs()));
        m.put("elapsedSecond", a.getElapsedSecond());
        m.put("riskScore", a.getRiskScore());
        m.put("riskLevel", a.getRiskLevel());
        m.put("stage", a.getStage());
        m.put("lowConfidence", Boolean.TRUE.equals(a.getLowConfidence()));
        return m;
    }

    public List<RiskEventVO> riskEvents(Long sessionId) {
        return riskEvents(sessionId, true);
    }

    private List<RiskEventVO> riskEvents(Long sessionId, boolean check) {
        if (check) {
            guard.session(sessionId);
        }
        return riskEventRepository.lambdaQuery().eq(RiskEventEntity::getSessionId, sessionId)
                .orderByAsc(RiskEventEntity::getElapsedSecond).list().stream().map(this::toVO).toList();
    }

    public RiskEventVO riskEvent(Long riskEventId) {
        RiskEventEntity e = riskEventRepository.getById(riskEventId);
        if (e == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "risk event " + riskEventId + " not found");
        }
        guard.session(e.getSessionId());
        return toVO(e);
    }

    public RiskEventVO toVO(RiskEventEntity e) {
        return RiskEventVO.builder().riskEventId(e.getId()).sessionId(e.getSessionId()).userId(e.getUserId())
                .timestamp(Views.nz(e.getTimestampMs())).elapsedSecond(e.getElapsedSecond()).riskScore(e.getRiskScore())
                .riskLevel(e.getRiskLevel()).code(e.getCode()).title(e.getTitle()).message(e.getMessage())
                .factors(json.fromJson(e.getFactorsJson(), new TypeReference<List<Map<String, Object>>>() {
                })).interventionId(e.getInterventionId()).createdAt(e.getCreatedAt()).build();
    }
}
