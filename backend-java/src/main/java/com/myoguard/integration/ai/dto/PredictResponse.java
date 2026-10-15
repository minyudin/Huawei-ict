package com.myoguard.integration.ai.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class PredictResponse {
    private String windowId;
    private String label;
    private Double fatigueProbability;
    private Double confidence;
    private String modelVersion;
    private AiFeatures features;
    private AiSignalQuality signalQuality;
    private Map<String, Object> explainability;
    private Double latencyMs;
}
