package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionStateWriter;
import com.myoguard.application.realtime.WindowJob;
import com.myoguard.application.realtime.WindowResultHandler;
import com.myoguard.application.support.Views;
import com.myoguard.common.JsonCodec;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.FatigueStage;
import com.myoguard.domain.enums.InterventionStatus;
import com.myoguard.domain.enums.RiskLevel;
import com.myoguard.domain.risk.RiskEngine;
import com.myoguard.domain.risk.RiskModels.RiskAssessment;
import com.myoguard.domain.risk.RiskModels.RiskInput;
import com.myoguard.domain.risk.RiskModels.WindowMetrics;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.InterventionEntity;
import com.myoguard.entity.RiskEventEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.SignalQualityEntity;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.infrastructure.redis.RealtimeStateService;
import com.myoguard.integration.ai.dto.AiFeatures;
import com.myoguard.integration.ai.dto.AiSignalQuality;
import com.myoguard.integration.ai.dto.PredictResponse;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.InterventionRepository;
import com.myoguard.repository.RiskEventRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.SignalQualityRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Handles one inference result: SQI gating → RiskEngine → fatigue stage → persistence (analysis_result,
 * signal_quality_record) → risk event + automatic intervention (3 consecutive HIGH windows, deduplicated
 * within 120 virtual seconds) → Redis latest state → realtime push (AI_RESULT, FEATURE_UPDATE,
 * RISK_UPDATE, SIGNAL_QUALITY, ALERT).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AnalysisPipelineService implements WindowResultHandler {
    private final MyoGuardProperties props;
    private final RiskEngine riskEngine;
    private final AnalysisResultRepository analysisRepository;
    private final SignalQualityRepository signalQualityRepository;
    private final RiskEventRepository riskEventRepository;
    private final NotificationService notificationService;
    private final InterventionRepository interventionRepository;
    private final SessionRepository sessionRepository;
    private final RealtimeStateService realtimeState;
    private final SessionStateWriter stateWriter;
    private final RealtimePublisher publisher;
    private final JsonCodec json;
    private final BaselineService baselineService;

    /** AI_RESULT payload (primitive longs keep window times numeric). */
    public record AiResultMessage(Long analysisId, String windowId, int windowIndex, String label,
                                  Double fatigueProbability, Double confidence, String modelVersion,
                                  Double elapsedSecond, long windowStartMs, long windowEndMs, String stage,
                                  boolean lowConfidence, Double latencyMs) {
    }

    public record RiskUpdateMessage(Double riskScore, String riskLevel, String stage, Double elapsedSecond,
                                    boolean lowConfidence, List<Map<String, Object>> factors, List<String> reasons) {
    }

    public record AlertMessage(String level, String code, String title, String message, Long riskEventId,
                               Long interventionId, Double riskScore, Double elapsedSecond) {
    }

    @Override
    public void onResult(SessionRuntime rt, WindowJob job, PredictResponse resp) {
        AiFeatures f = resp.getFeatures() == null ? new AiFeatures() : resp.getFeatures();
        AiSignalQuality q = resp.getSignalQuality();
        Double sqi = q == null ? null : q.getSqi();
        boolean low = sqi != null && sqi < props.getRisk().getSqiLowConfidenceThreshold();
        double p = resp.getFatigueProbability() == null ? 0.0 : resp.getFatigueProbability();
        double sittingSeconds = rt.sittingSeconds(job.elapsedSecond());

        RiskAssessment risk;
        if (!low) {
            risk = riskEngine.assess(new RiskInput(p, f.getMultiPeakRatio(), sittingSeconds / 60.0,
                    new WindowMetrics(f.getRms(), f.getMdf(), f.getMultiPeakRatio(), f.getSymmetryIndex()), rt.getBaseline()));
            rt.setLastRisk(risk);
        } else {
            risk = rt.getLastRisk(); // keep previous risk, window excluded from risk calculation
        }
        FatigueStage stage = rt.getStageTracker().update(p, risk == null ? 0 : risk.riskScore(), sittingSeconds, low);

        AnalysisResultEntity a = new AnalysisResultEntity();
        a.setSessionId(rt.getSessionId());
        a.setWindowIndex(job.windowIndex());
        a.setWindowId(job.windowId());
        a.setTimestampMs(job.timestampMs());
        a.setWindowStartMs(job.windowStartMs());
        a.setWindowEndMs(job.windowEndMs());
        a.setElapsedSecond(Views.round(job.elapsedSecond(), 2));
        a.setLabel(resp.getLabel());
        a.setFatigueProbability(p);
        a.setConfidence(resp.getConfidence());
        a.setModelVersion(resp.getModelVersion());
        a.setRms(f.getRms());
        a.setMav(f.getMav());
        a.setWl(f.getWl());
        a.setZc(f.getZc());
        a.setMdf(f.getMdf());
        a.setMnf(f.getMnf());
        a.setPeakCount(f.getPeakCount());
        a.setMultiPeakRatio(f.getMultiPeakRatio());
        a.setPsa5to10(f.getPsa5to10());
        a.setRmsLeft(f.getRmsLeft());
        a.setRmsRight(f.getRmsRight());
        a.setMdfLeft(f.getMdfLeft());
        a.setMdfRight(f.getMdfRight());
        a.setSymmetryIndex(f.getSymmetryIndex());
        a.setCorrelation(f.getCorrelation());
        a.setSqi(sqi);
        a.setLowConfidence(low);
        a.setStage(stage.name());
        a.setLatencyMs(resp.getLatencyMs());
        if (risk != null) {
            a.setRiskScore(risk.riskScore());
            a.setRiskLevel(risk.riskLevel().name());
            a.setRiskFactorsJson(json.toJson(risk.factors()));
        }
        analysisRepository.save(a);

        SignalQualityEntity sq = new SignalQualityEntity();
        sq.setSessionId(rt.getSessionId());
        sq.setAnalysisId(a.getId());
        sq.setWindowIndex(job.windowIndex());
        sq.setTimestampMs(job.timestampMs());
        sq.setElapsedSecond(a.getElapsedSecond());
        sq.setLowConfidence(low);
        if (q != null) {
            sq.setSqi(q.getSqi());
            sq.setLevel(q.getLevel());
            sq.setContact(q.getContact());
            sq.setPowerlineNoise(q.getPowerlineNoise());
            sq.setBaselineDrift(q.getBaselineDrift());
            sq.setSaturation(q.getSaturation());
            sq.setMotionArtifact(q.getMotionArtifact());
            sq.setMessagesJson(json.toJson(q.getMessages()));
            sq.setPerChannelJson(json.toJson(q.getPerChannel()));
        }
        signalQualityRepository.save(sq);

        if (rt.getBaseline() == null && !low && rt.getUserId() != null && job.windowIndex() % 10 == 0) {
            baselineService.autoCalibrate(rt.getUserId(), rt.getSessionId());
        }

        // consecutive HIGH counter (low-confidence windows neither count nor reset)
        AlertMessage alert = null;
        if (!low && risk != null) {
            rt.setConsecutiveHigh(risk.riskLevel() == RiskLevel.HIGH ? rt.getConsecutiveHigh() + 1 : 0);
            Double lastEvent = rt.getLastEventVirtualSecond();
            if (rt.getConsecutiveHigh() >= props.getRisk().getHighConsecutiveWindows()
                    && (lastEvent == null || job.elapsedSecond() - lastEvent >= props.getRisk().getEventDedupeVirtualSeconds())
                    && !hasOpenIntervention(rt.getSessionId(), job.elapsedSecond())) {
                rt.setLastEventVirtualSecond(job.elapsedSecond());
                alert = createRiskEvent(rt, job, a, risk, sittingSeconds);
            }
        }

        if (!rt.isOffline()) {
            sessionRepository.lambdaUpdate()
                    .set(SessionEntity::getLatestFatigueProbability, p)
                    .set(risk != null, SessionEntity::getLatestRiskScore, risk == null ? null : risk.riskScore())
                    .set(risk != null, SessionEntity::getLatestRiskLevel, risk == null ? null : risk.riskLevel().name())
                    .set(SessionEntity::getDurationSeconds, Views.round(rt.elapsedSeconds(), 2))
                    .set(SessionEntity::getTimeScale, rt.getClock().scale())
                    .set(SessionEntity::getSampleCount, rt.sampleCount())
                    .eq(SessionEntity::getId, rt.getSessionId())
                    .update();
        }

        writeRedis(rt, job, a, q, risk, stage, low);
        publish(rt, job, a, f, q, risk, stage, low, alert);
    }

    /** FEATURE_UPDATE carries the per-electrode indicators when the AI service provides them (12-channel patch). */
    private static Map<String, Object> withPerChannel(Map<String, Object> features, AiFeatures f) {
        if (f == null || f.getPerChannel() == null || f.getPerChannel().isEmpty()) {
            return features;
        }
        Map<String, Object> out = new LinkedHashMap<>(features);
        out.put("perChannel", f.getPerChannel());
        return out;
    }

    /**
     * One pending suggestion at a time: while an intervention created within the last
     * {@code openInterventionWindowVirtualSeconds} is still SUGGESTED / IN_PROGRESS, no new event is raised.
     */
    private boolean hasOpenIntervention(Long sessionId, double elapsedSecond) {
        double window = props.getRisk().getOpenInterventionWindowVirtualSeconds();
        return interventionRepository.lambdaQuery()
                .eq(InterventionEntity::getSessionId, sessionId)
                .in(InterventionEntity::getStatus, InterventionStatus.SUGGESTED.name(), InterventionStatus.IN_PROGRESS.name())
                .ge(InterventionEntity::getCreatedElapsedSecond, elapsedSecond - window)
                .count() > 0;
    }

    private AlertMessage createRiskEvent(SessionRuntime rt, WindowJob job, AnalysisResultEntity a, RiskAssessment risk,
                                         double sittingSeconds) {
        long minutes = Math.round(sittingSeconds / 60.0);
        String title = "腰肌疲劳风险较高";
        String message = "已连续久坐 " + minutes + " 分钟，风险评分 " + Math.round(risk.riskScore())
                + "，建议站立活动 3–5 分钟。";

        RiskEventEntity ev = new RiskEventEntity();
        ev.setSessionId(rt.getSessionId());
        ev.setUserId(rt.getUserId());
        ev.setAnalysisId(a.getId());
        ev.setTimestampMs(job.timestampMs());
        ev.setElapsedSecond(a.getElapsedSecond());
        ev.setRiskScore(risk.riskScore());
        ev.setRiskLevel(risk.riskLevel().name());
        ev.setCode("HIGH_FATIGUE_RISK");
        ev.setTitle(title);
        ev.setMessage(message);
        ev.setFactorsJson(json.toJson(risk.factors()));
        riskEventRepository.save(ev);

        InterventionEntity iv = new InterventionEntity();
        iv.setSessionId(rt.getSessionId());
        iv.setUserId(rt.getUserId());
        iv.setRiskEventId(ev.getId());
        iv.setType("STAND_AND_STRETCH");
        iv.setTitle("建议起身活动");
        iv.setContent("已连续久坐 " + minutes + " 分钟，腰部肌肉出现持续高疲劳风险，建议立即起身站立，"
                + "做 3–5 分钟腰背伸展（双手叉腰后仰、左右侧屈、原地踏步），完成后再继续工作。");
        iv.setDurationMinutes(5);
        iv.setStatus(InterventionStatus.SUGGESTED.name());
        iv.setSource("AUTO");
        iv.setCreatedElapsedSecond(a.getElapsedSecond());
        interventionRepository.lambdaUpdate().set(InterventionEntity::getStatus, InterventionStatus.EXPIRED.name())
                .eq(InterventionEntity::getSessionId, rt.getSessionId())
                .eq(InterventionEntity::getStatus, InterventionStatus.SUGGESTED.name()).update();
        interventionRepository.save(iv);

        riskEventRepository.lambdaUpdate().set(RiskEventEntity::getInterventionId, iv.getId())
                .eq(RiskEventEntity::getId, ev.getId()).update();
        notificationService.notify(rt.getUserId(), NotificationService.RISK, "HIGH", title, message, rt.getSessionId());
        log.info("Risk event created: session={} elapsed={}s score={} intervention={}",
                rt.getSessionId(), a.getElapsedSecond(), risk.riskScore(), iv.getId());
        return new AlertMessage("HIGH", "HIGH_FATIGUE_RISK", title, message, ev.getId(), iv.getId(),
                risk.riskScore(), a.getElapsedSecond());
    }

    private void writeRedis(SessionRuntime rt, WindowJob job, AnalysisResultEntity a, AiSignalQuality q,
                            RiskAssessment risk, FatigueStage stage, boolean low) {
        Map<String, Object> ai = new LinkedHashMap<>();
        ai.put("analysisId", String.valueOf(a.getId()));
        ai.put("windowId", a.getWindowId());
        ai.put("label", a.getLabel());
        ai.put("fatigueProbability", a.getFatigueProbability());
        ai.put("confidence", a.getConfidence());
        ai.put("modelVersion", a.getModelVersion());
        ai.put("timestamp", job.timestampMs());
        ai.put("elapsedSecond", a.getElapsedSecond());
        ai.put("stage", stage.name());
        ai.put("lowConfidence", low);
        ai.put("features", Views.realtimeFeatures(a));
        realtimeState.saveLatestAi(rt.getSessionId(), ai);

        if (risk != null) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("riskScore", risk.riskScore());
            r.put("riskLevel", risk.riskLevel().name());
            r.put("timestamp", job.timestampMs());
            r.put("elapsedSecond", a.getElapsedSecond());
            r.put("factors", risk.factors());
            r.put("reasons", risk.reasons());
            r.put("baselineDeviation", risk.baselineDeviation());
            r.put("stage", stage.name());
            r.put("lowConfidence", low);
            realtimeState.saveLatestRisk(rt.getSessionId(), r);
        }
        if (q != null) {
            Map<String, Object> s = sqiMap(q, low);
            s.put("timestamp", job.timestampMs());
            realtimeState.saveLatestSqi(rt.getSessionId(), s);
        }
        if (!rt.isOffline()) {
            for (Map.Entry<String, float[]> e : job.channels().entrySet()) {
                realtimeState.saveLatestWindow(rt.getSessionId(), e.getKey(), e.getValue());
            }
            stateWriter.write(rt);
        }
    }

    private Map<String, Object> sqiMap(AiSignalQuality q, boolean low) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("sqi", q.getSqi());
        s.put("level", q.getLevel());
        s.put("contact", q.getContact());
        s.put("powerlineNoise", q.getPowerlineNoise());
        s.put("baselineDrift", q.getBaselineDrift());
        s.put("saturation", q.getSaturation());
        s.put("motionArtifact", q.getMotionArtifact());
        s.put("messages", q.getMessages() == null ? List.of() : q.getMessages());
        s.put("perChannel", q.getPerChannel());
        s.put("goodChannels", q.getGoodChannels());
        s.put("totalChannels", q.getTotalChannels());
        s.put("lowConfidence", low);
        return s;
    }

    private void publish(SessionRuntime rt, WindowJob job, AnalysisResultEntity a, AiFeatures f, AiSignalQuality q,
                         RiskAssessment risk, FatigueStage stage, boolean low, AlertMessage alert) {
        if (!publisher.hasSubscribers(rt.getSessionId())) {
            return;
        }
        long ts = job.timestampMs();
        publisher.publishAnalysisResult(rt.getSessionId(), ts,
                new AiResultMessage(a.getId(), a.getWindowId(), job.windowIndex(), a.getLabel(), a.getFatigueProbability(),
                        a.getConfidence(), a.getModelVersion(), a.getElapsedSecond(), job.windowStartMs(), job.windowEndMs(),
                        stage.name(), low, a.getLatencyMs()),
                withPerChannel(Views.realtimeFeatures(a), f));
        if (risk != null) {
            publisher.publishRiskUpdate(rt.getSessionId(), ts, new RiskUpdateMessage(risk.riskScore(), risk.riskLevel().name(),
                    stage.name(), a.getElapsedSecond(), low,
                    risk.factors().stream().map(fct -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("name", fct.name());
                        m.put("value", fct.value());
                        m.put("weight", fct.weight());
                        m.put("normalized", fct.normalized());
                        return m;
                    }).toList(), risk.reasons()));
        }
        if (q != null) {
            publisher.publishSignalQuality(rt.getSessionId(), ts, sqiMap(q, low));
        }
        if (alert != null) {
            publisher.publishRiskEvent(rt.getSessionId(), ts, alert);
        }
    }
}
