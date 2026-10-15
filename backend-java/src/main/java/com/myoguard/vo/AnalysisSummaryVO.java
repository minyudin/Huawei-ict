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
public class AnalysisSummaryVO {
    private Double averageFatigueProbability;
    private Double maxFatigueProbability;
    private Double fatigueStartSecond;
    private Double highRiskDurationSeconds;
    private Double averageRms;
    private Double averageMdf;
    private Double averageMultiPeakRatio;
    private Double averageRisk;
    private Double maxRisk;
    private int windowCount;
    private int lowConfidenceWindows;
    private Double durationSeconds;
}
