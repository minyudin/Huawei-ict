package com.myoguard.domain.risk;

import com.myoguard.domain.risk.RiskModels.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Risk formula of the unified baseline doc, section 5:
 * <pre>
 * riskScore = 100 × (0.50·P + 0.20·min(MPR/0.15,1) + 0.15·min(sittingMin/90,1) + 0.15·BaselineDev)
 * BaselineDev = mean(|cur−base|/|base|) over rms, mdf, multiPeakRatio, symmetryIndex, clipped to [0,1]
 * no baseline → BaselineDev weight is added to P (0.65·P)
 * </pre>
 * Score is rounded to an integer; 0–30 LOW, 31–60 MEDIUM, 61–100 HIGH.
 */
@Component
public class BaselineRiskEngine implements RiskEngine {
    static final double W_P = 0.50;
    static final double W_MPR = 0.20;
    static final double W_SIT = 0.15;
    static final double W_BASE = 0.15;
    static final double MPR_REF = 0.15;
    static final double SIT_REF_MIN = 90.0;

    @Override
    public RiskAssessment assess(RiskInput in) {
        double p = clip01(in.fatigueProbability());
        double mpr = in.multiPeakRatio() == null ? 0.0 : Math.max(0, in.multiPeakRatio());
        double mprNorm = Math.min(mpr / MPR_REF, 1.0);
        double sitMin = Math.max(0, in.sittingMinutes());
        double sitNorm = Math.min(sitMin / SIT_REF_MIN, 1.0);
        Double dev = baselineDeviation(in.current(), in.baseline());

        double wP = dev == null ? W_P + W_BASE : W_P;
        double wBase = dev == null ? 0.0 : W_BASE;
        double raw = 100.0 * (wP * p + W_MPR * mprNorm + W_SIT * sitNorm + wBase * (dev == null ? 0 : dev));
        double score = Math.max(0, Math.min(100, Math.round(raw)));

        List<RiskFactor> factors = List.of(
                new RiskFactor("FATIGUE_PROBABILITY", round(p, 4), wP, round(p, 4)),
                new RiskFactor("MULTI_PEAK_RATIO", round(mpr, 4), W_MPR, round(mprNorm, 4)),
                new RiskFactor("SITTING_DURATION", round(sitMin, 1), W_SIT, round(sitNorm, 4)),
                new RiskFactor("BASELINE_DEVIATION", dev == null ? 0.0 : round(dev, 4), wBase, dev == null ? 0.0 : round(dev, 4)));

        List<String> reasons = new ArrayList<>();
        if (p >= 0.6) reasons.add("模型判定疲劳概率较高（" + Math.round(p * 100) + "%）");
        if (mprNorm >= 0.8) reasons.add("多峰事件比例偏高（" + Math.round(mpr * 100) + "%）");
        if (sitNorm >= 0.66) reasons.add("已连续久坐约 " + Math.round(sitMin) + " 分钟");
        if (dev != null && dev >= 0.3) reasons.add("肌电指标明显偏离个人基线（" + Math.round(dev * 100) + "%）");
        return new RiskAssessment(score, RiskModels.levelOf(score), factors, dev == null ? null : round(dev, 4), reasons);
    }

    /** Mean absolute relative deviation vs baseline, clipped to [0,1]; null when no usable baseline. */
    static Double baselineDeviation(WindowMetrics cur, BaselineMetrics base) {
        if (cur == null || base == null) {
            return null;
        }
        double sum = 0;
        int n = 0;
        double[][] pairs = {
                {nz(cur.rms()), nz(base.rms())},
                {nz(cur.mdf()), nz(base.mdf())},
                {nz(cur.multiPeakRatio()), nz(base.multiPeakRatio())},
                {nz(cur.symmetryIndex()), nz(base.symmetryIndex())}};
        for (double[] pr : pairs) {
            if (Double.isNaN(pr[0]) || Double.isNaN(pr[1]) || Math.abs(pr[1]) < 1e-9) {
                continue;
            }
            sum += Math.abs(pr[0] - pr[1]) / Math.abs(pr[1]);
            n++;
        }
        if (n == 0) {
            return null;
        }
        return clip01(sum / n);
    }

    private static double nz(Double d) {
        return d == null ? Double.NaN : d;
    }

    private static double clip01(double v) {
        return Double.isNaN(v) ? 0 : Math.max(0, Math.min(1, v));
    }

    private static double round(double v, int digits) {
        double f = Math.pow(10, digits);
        return Math.round(v * f) / f;
    }
}
