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
public class PredictRequest {
    private String sessionId;
    private String windowId;
    private Integer samplingRate;
    private Map<String, float[]> channels;
    private String modelVersion;
    private Boolean returnFeatures;
    private Boolean returnExplainability;
}
