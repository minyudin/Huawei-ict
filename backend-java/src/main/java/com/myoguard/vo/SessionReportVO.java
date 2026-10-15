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
public class SessionReportVO {
    private Long sessionId;
    private Long userId;
    private String status;
    private String protocol;
    private String sourceType;
    private Double durationSeconds;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Double averageRisk;
    private Double maxRisk;
    private Double averageFatigueProbability;
    private Double maxFatigueProbability;
    private Double highRiskDurationSeconds;
    private Double fatigueStartSecond;
    private Double averageRms;
    private Double averageMdf;
    private Double averageMultiPeakRatio;
    private int windowCount;
    private int lowConfidenceWindows;
    private int riskEventCount;
    private List<String> keyFindings;
    private List<Map<String, Object>> interventionSummary;
    private Map<String, Object> stageDistribution;
    private BaselineComparisonVO baselineComparison;
    private String disclaimer;
}
