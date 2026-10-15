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
public class SignalQualityVO {
    private long timestamp;
    private Double elapsedSecond;
    private Integer windowIndex;
    private Double sqi;
    private String level;
    private String contact;
    private Double powerlineNoise;
    private Double baselineDrift;
    private Boolean saturation;
    private Boolean motionArtifact;
    private boolean lowConfidence;
    private List<String> messages;
    private Map<String, Object> perChannel;
}
