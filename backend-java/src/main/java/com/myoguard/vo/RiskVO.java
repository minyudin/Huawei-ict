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
public class RiskVO {
    private Double riskScore;
    private String riskLevel;
    private long timestamp;
    private Double elapsedSecond;
    private List<Map<String, Object>> factors;
    private String stage;
    private boolean lowConfidence;
    private List<String> reasons;
    private Double baselineDeviation;
}
