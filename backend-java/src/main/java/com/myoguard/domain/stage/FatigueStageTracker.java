package com.myoguard.domain.stage;

import com.myoguard.domain.enums.FatigueStage;

/**
 * Per-session fatigue stage state machine (one instance per session, not thread-safe; called in
 * window order). Rule, evaluated on exponentially smoothed values (alpha = 0.3):
 * <ol>
 *   <li>smoothed risk ≥ 61 → HIGH_RISK</li>
 *   <li>peak smoothed P since last calm phase ≥ 0.6 and current smoothed P ≤ peak − 0.15 and &lt; 0.5 → RECOVERY
 *       (kept until smoothed P &lt; 0.2, which resets the peak)</li>
 *   <li>smoothed P ≥ 0.6 → FATIGUE_ACCUMULATION</li>
 *   <li>smoothed P ≥ 0.35 → MILD_FATIGUE</li>
 *   <li>otherwise NORMAL during the first 600 virtual seconds of sitting, STABLE afterwards</li>
 * </ol>
 * Low-confidence windows (SQI &lt; 40) do not update the state and return the previous stage.
 */
public class FatigueStageTracker {
    public static final double ALPHA = 0.3;
    public static final double HIGH_RISK_SCORE = 61;
    public static final double ACCUMULATION_P = 0.6;
    public static final double MILD_P = 0.35;
    public static final double RECOVERY_DROP = 0.15;
    public static final double RECOVERY_MAX_P = 0.5;
    public static final double CALM_P = 0.2;
    public static final double WARMUP_SECONDS = 600;

    private Double smoothP;
    private Double smoothRisk;
    private double peakP;
    private FatigueStage stage = FatigueStage.NORMAL;

    public FatigueStage update(double probability, double riskScore, double sittingSeconds, boolean lowConfidence) {
        if (lowConfidence) {
            return stage;
        }
        smoothP = smoothP == null ? probability : ALPHA * probability + (1 - ALPHA) * smoothP;
        smoothRisk = smoothRisk == null ? riskScore : ALPHA * riskScore + (1 - ALPHA) * smoothRisk;
        peakP = Math.max(peakP, smoothP);

        if (smoothRisk >= HIGH_RISK_SCORE) {
            stage = FatigueStage.HIGH_RISK;
        } else if (peakP >= ACCUMULATION_P && smoothP <= peakP - RECOVERY_DROP && smoothP < RECOVERY_MAX_P) {
            stage = FatigueStage.RECOVERY;
            if (smoothP < CALM_P) {
                peakP = smoothP;
                stage = FatigueStage.STABLE;
            }
        } else if (smoothP >= ACCUMULATION_P) {
            stage = FatigueStage.FATIGUE_ACCUMULATION;
        } else if (smoothP >= MILD_P) {
            stage = FatigueStage.MILD_FATIGUE;
        } else {
            stage = sittingSeconds < WARMUP_SECONDS ? FatigueStage.NORMAL : FatigueStage.STABLE;
            if (smoothP < CALM_P) {
                peakP = smoothP;
            }
        }
        return stage;
    }

    public FatigueStage current() {
        return stage;
    }

    public Double smoothedProbability() {
        return smoothP;
    }

    /** Called when sitting is interrupted by an intervention: the next calm phase counts as warm-up again. */
    public void markIntervention() {
        // keep smoothing so that RECOVERY can be detected from the remembered peak
    }
}
