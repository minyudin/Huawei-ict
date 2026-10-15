package com.myoguard.application;

import com.myoguard.application.support.Views;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.vo.AnalysisSummaryVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.function.Function;

/**
 * Session analysis summary (contract 10.3). Low-confidence windows (SQI &lt; 40) are excluded from
 * averages. fatigueStartSecond = virtual second of the first of three consecutive FATIGUE windows.
 * highRiskDurationSeconds = sum of virtual time covered by HIGH-risk windows.
 */
@Service
@RequiredArgsConstructor
public class SessionSummaryService {
    private final AnalysisResultRepository analysisRepository;

    public List<AnalysisResultEntity> windows(Long sessionId) {
        return analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .orderByAsc(AnalysisResultEntity::getWindowIndex).list();
    }

    public AnalysisSummaryVO summarize(List<AnalysisResultEntity> all, Double durationSeconds) {
        List<AnalysisResultEntity> valid = all.stream().filter(a -> !Boolean.TRUE.equals(a.getLowConfidence())).toList();
        List<AnalysisResultEntity> basis = valid.isEmpty() ? all : valid;

        Double fatigueStart = null;
        int run = 0;
        for (AnalysisResultEntity a : valid) {
            if ("FATIGUE".equals(a.getLabel())) {
                run++;
                if (run == 3) {
                    int idx = valid.indexOf(a);
                    fatigueStart = valid.get(idx - 2).getElapsedSecond();
                    break;
                }
            } else {
                run = 0;
            }
        }

        double highRisk = 0;
        double typicalDt = typicalStep(all);
        for (int i = 0; i < all.size(); i++) {
            AnalysisResultEntity a = all.get(i);
            if (Boolean.TRUE.equals(a.getLowConfidence()) || !"HIGH".equals(a.getRiskLevel())) {
                continue;
            }
            double dt = typicalDt;
            if (i > 0 && a.getElapsedSecond() != null && all.get(i - 1).getElapsedSecond() != null) {
                dt = a.getElapsedSecond() - all.get(i - 1).getElapsedSecond();
                if (dt <= 0 || dt > typicalDt * 5) {
                    dt = typicalDt;
                }
            }
            highRisk += dt;
        }

        return AnalysisSummaryVO.builder()
                .averageFatigueProbability(Views.round(avg(basis, AnalysisResultEntity::getFatigueProbability), 4))
                .maxFatigueProbability(Views.round(max(basis, AnalysisResultEntity::getFatigueProbability), 4))
                .fatigueStartSecond(Views.round(fatigueStart, 1))
                .highRiskDurationSeconds(Views.round(highRisk, 1))
                .averageRms(Views.round(avg(basis, AnalysisResultEntity::getRms), 5))
                .averageMdf(Views.round(avg(basis, AnalysisResultEntity::getMdf), 3))
                .averageMultiPeakRatio(Views.round(avg(basis, AnalysisResultEntity::getMultiPeakRatio), 4))
                .averageRisk(Views.round(avg(valid, AnalysisResultEntity::getRiskScore), 1))
                .maxRisk(Views.round(max(valid, AnalysisResultEntity::getRiskScore), 1))
                .windowCount(all.size())
                .lowConfidenceWindows(all.size() - valid.size())
                .durationSeconds(Views.round(durationSeconds, 1))
                .build();
    }

    private static double typicalStep(List<AnalysisResultEntity> all) {
        if (all.size() < 2) {
            return 1.0;
        }
        AnalysisResultEntity first = all.get(0), last = all.get(all.size() - 1);
        if (first.getElapsedSecond() == null || last.getElapsedSecond() == null) {
            return 1.0;
        }
        double d = (last.getElapsedSecond() - first.getElapsedSecond()) / (all.size() - 1);
        return d > 0 ? d : 1.0;
    }

    public static Double avg(List<AnalysisResultEntity> list, Function<AnalysisResultEntity, Double> f) {
        double s = 0;
        int n = 0;
        for (AnalysisResultEntity a : list) {
            Double v = f.apply(a);
            if (v != null && !v.isNaN()) {
                s += v;
                n++;
            }
        }
        return n == 0 ? null : s / n;
    }

    public static Double max(List<AnalysisResultEntity> list, Function<AnalysisResultEntity, Double> f) {
        Double m = null;
        for (AnalysisResultEntity a : list) {
            Double v = f.apply(a);
            if (v != null && !v.isNaN() && (m == null || v > m)) {
                m = v;
            }
        }
        return m;
    }
}
