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
public class AiFeatures {
    private Double rms;
    private Double mav;
    private Double wl;
    private Double zc;
    private Double mdf;
    private Double mnf;
    private Double peakCount;
    private Double multiPeakRatio;
    private Double psa5to10;
    private Double rmsLeft;
    private Double rmsRight;
    private Double mdfLeft;
    private Double mdfRight;
    private Double symmetryIndex;
    private Double correlation;
    /** Per-electrode indicators (CH1..CH12): rms, mdf, multiPeakRatio, peakCount. Forwarded in FEATURE_UPDATE. */
    private java.util.Map<String, java.util.Map<String, Object>> perChannel;
}
