package com.myoguard.application.support;

import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.common.JsonCodec;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.SignalQualityEntity;
import com.myoguard.vo.AnalysisVO;
import com.myoguard.vo.SignalQualityVO;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Entity → VO conversions shared by several services. */
public final class Views {
    private Views() {
    }

    public static Map<String, Object> features(AnalysisResultEntity a) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("rms", a.getRms());
        f.put("mav", a.getMav());
        f.put("wl", a.getWl());
        f.put("zc", a.getZc());
        f.put("mdf", a.getMdf());
        f.put("mnf", a.getMnf());
        f.put("peakCount", a.getPeakCount());
        f.put("multiPeakRatio", a.getMultiPeakRatio());
        f.put("psa5to10", a.getPsa5to10());
        f.put("rmsLeft", a.getRmsLeft());
        f.put("rmsRight", a.getRmsRight());
        f.put("mdfLeft", a.getMdfLeft());
        f.put("mdfRight", a.getMdfRight());
        f.put("symmetryIndex", a.getSymmetryIndex());
        f.put("correlation", a.getCorrelation());
        return f;
    }

    /** The six realtime features of FEATURE_UPDATE / realtime endpoint (contract 9.1 / 22.5). */
    public static Map<String, Object> realtimeFeatures(AnalysisResultEntity a) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("rmsLeft", a.getRmsLeft());
        f.put("rmsRight", a.getRmsRight());
        f.put("mdfLeft", a.getMdfLeft());
        f.put("mdfRight", a.getMdfRight());
        f.put("multiPeakRatio", a.getMultiPeakRatio());
        f.put("symmetryIndex", a.getSymmetryIndex());
        f.put("rms", a.getRms());
        f.put("mdf", a.getMdf());
        f.put("mnf", a.getMnf());
        f.put("psa5to10", a.getPsa5to10());
        f.put("correlation", a.getCorrelation());
        return f;
    }

    public static AnalysisVO analysis(AnalysisResultEntity a, JsonCodec json) {
        return AnalysisVO.builder()
                .analysisId(a.getId())
                .sessionId(a.getSessionId())
                .windowId(a.getWindowId())
                .windowIndex(a.getWindowIndex() == null ? 0 : a.getWindowIndex())
                .timestamp(nz(a.getTimestampMs()))
                .windowStartMs(nz(a.getWindowStartMs()))
                .windowEndMs(nz(a.getWindowEndMs()))
                .elapsedSecond(a.getElapsedSecond())
                .label(a.getLabel())
                .fatigueProbability(a.getFatigueProbability())
                .confidence(a.getConfidence())
                .modelVersion(a.getModelVersion())
                .sqi(a.getSqi())
                .lowConfidence(Boolean.TRUE.equals(a.getLowConfidence()))
                .riskScore(a.getRiskScore())
                .riskLevel(a.getRiskLevel())
                .stage(a.getStage())
                .latencyMs(a.getLatencyMs())
                .features(features(a))
                .riskFactors(json == null ? null : json.fromJson(a.getRiskFactorsJson(), new TypeReference<List<Map<String, Object>>>() {
                }))
                .build();
    }

    public static SignalQualityVO signalQuality(SignalQualityEntity q, JsonCodec json) {
        return SignalQualityVO.builder()
                .timestamp(nz(q.getTimestampMs()))
                .elapsedSecond(q.getElapsedSecond())
                .windowIndex(q.getWindowIndex())
                .sqi(q.getSqi())
                .level(q.getLevel())
                .contact(q.getContact())
                .powerlineNoise(q.getPowerlineNoise())
                .baselineDrift(q.getBaselineDrift())
                .saturation(q.getSaturation())
                .motionArtifact(q.getMotionArtifact())
                .lowConfidence(Boolean.TRUE.equals(q.getLowConfidence()))
                .messages(json.fromJson(q.getMessagesJson(), new TypeReference<List<String>>() {
                }))
                .perChannel(json.fromJson(q.getPerChannelJson(), new TypeReference<Map<String, Object>>() {
                }))
                .build();
    }

    public static long nz(Long v) {
        return v == null ? 0L : v;
    }

    public static Double round(Double v, int digits) {
        if (v == null || v.isNaN() || v.isInfinite()) {
            return null;
        }
        double f = Math.pow(10, digits);
        return Math.round(v * f) / f;
    }
}
