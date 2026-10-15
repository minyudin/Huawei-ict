package com.myoguard.domain.risk;

import com.myoguard.domain.enums.RiskLevel;

import java.util.List;

/** Value types of the risk domain. */
public final class RiskModels {
    private RiskModels() {
    }

    /** Personal baseline metrics (any may be null). */
    public record BaselineMetrics(Double rms, Double mdf, Double multiPeakRatio, Double symmetryIndex,
                                  Double fatigueProbability) {
    }

    /** Current window metrics used for baseline deviation. */
    public record WindowMetrics(Double rms, Double mdf, Double multiPeakRatio, Double symmetryIndex) {
    }

    public record RiskInput(double fatigueProbability, Double multiPeakRatio, double sittingMinutes,
                            WindowMetrics current, BaselineMetrics baseline) {
    }

    public record RiskFactor(String name, double value, double weight, double normalized) {
    }

    public record RiskAssessment(double riskScore, RiskLevel riskLevel, List<RiskFactor> factors,
                                 Double baselineDeviation, List<String> reasons) {
    }

    public static RiskLevel levelOf(double score) {
        if (score >= 61) {
            return RiskLevel.HIGH;
        }
        if (score >= 31) {
            return RiskLevel.MEDIUM;
        }
        return RiskLevel.LOW;
    }
}
