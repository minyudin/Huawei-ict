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
public class RiskEventVO {
    private Long riskEventId;
    private Long sessionId;
    private Long userId;
    private long timestamp;
    private Double elapsedSecond;
    private Double riskScore;
    private String riskLevel;
    private String code;
    private String title;
    private String message;
    private List<Map<String, Object>> factors;
    private Long interventionId;
    private LocalDateTime createdAt;
}
