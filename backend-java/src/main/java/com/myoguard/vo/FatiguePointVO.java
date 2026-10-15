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
public class FatiguePointVO {
    private long timestamp;
    private Double elapsedSecond;
    private String stage;
    private Double fatigueProbability;
    private Double riskScore;
    private String riskLevel;
    private String label;
    private boolean lowConfidence;
}
