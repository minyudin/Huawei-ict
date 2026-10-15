package com.myoguard.integration.ai.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class AiSignalQuality {
    private Double sqi;
    private String level;
    private String contact;
    private Double powerlineNoise;
    private Double baselineDrift;
    private Boolean saturation;
    private Boolean motionArtifact;
    private List<String> messages;
    private Map<String, Map<String, Object>> perChannel;
    /** Electrodes with SQI ≥ 70 / total electrodes (12 for the FES patch). */
    private Integer goodChannels;
    private Integer totalChannels;
}
