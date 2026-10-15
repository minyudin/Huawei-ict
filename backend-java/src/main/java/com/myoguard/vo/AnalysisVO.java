package com.myoguard.vo;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AnalysisVO {
    private Long analysisId;
    private Long sessionId;
    private String windowId;
    private int windowIndex;
    private long timestamp;
    private long windowStartMs;
    private long windowEndMs;
    private Double elapsedSecond;
    private String label;
    private Double fatigueProbability;
    private Double confidence;
    private String modelVersion;
    private Double sqi;
    private boolean lowConfidence;
    private Double riskScore;
    private String riskLevel;
    private String stage;
    private Double latencyMs;
    private Map<String, Object> features;
    private List<Map<String, Object>> riskFactors;
}
