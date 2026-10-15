package com.myoguard.integration.ai.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class SimulateRequest {
    private String profile;
    private Integer samplingRate;
    private Double virtualStartSecond;
    private Integer durationMs;
    private Double timeScale;
    private Integer seed;
    /** Session channels (CH1..CH12 for the FES patch, or LEFT/RIGHT); Python generates exactly these. */
    private java.util.List<String> channels;
}
