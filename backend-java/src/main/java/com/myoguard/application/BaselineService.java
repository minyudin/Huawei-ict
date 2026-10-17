package com.myoguard.application;

import lombok.extern.slf4j.Slf4j;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.dto.BaselineBuildRequest;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.BaselineEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.BaselineRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.vo.BaselineComparisonVO;
import com.myoguard.vo.BaselineVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Personal baseline (decoupling spec section 8): createBaseline / getBaseline / compareCurrent.
 * Strategies: AVERAGE_NORMAL_WINDOWS (mean of good-quality windows labelled NORMAL; default) and
 * EARLY_WINDOWS (mean of good-quality windows of the first 600 virtual seconds).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BaselineService {
    public static final String AVERAGE_NORMAL_WINDOWS = "AVERAGE_NORMAL_WINDOWS";
    public static final String AUTO_CALIBRATION = "AUTO_CALIBRATION";
    /** good-quality NORMAL windows needed before the first-use calibration produces a provisional baseline */
    public static final int CALIBRATION_WINDOWS = 30;
    public static final String EARLY_WINDOWS = "EARLY_WINDOWS";
    private static final int COMPARISON_WINDOWS = 10;

    private final BaselineRepository baselineRepository;
    private final SessionRepository sessionRepository;
    private final AnalysisResultRepository analysisRepository;
    private final SessionRuntimeRegistry registry;
    private final AccessGuard guard;
    private final Set<Long> calibrating = ConcurrentHashMap.newKeySet();

    public BaselineEntity latest(Long userId) {
        return baselineRepository.lambdaQuery().eq(BaselineEntity::getUserId, userId)
                .orderByDesc(BaselineEntity::getVersion).last("LIMIT 1").one();
    }

    public BaselineVO get(Long userId) {
        guard.checkUser(userId);
        BaselineEntity b = latest(userId);
        return b == null ? null : toVO(b);
    }

    public BaselineVO build(Long userId, BaselineBuildRequest req) {
        guard.checkUser(userId);
        String strategy = req == null || req.getStrategy() == null ? AVERAGE_NORMAL_WINDOWS : req.getStrategy().toUpperCase();
        if (!AVERAGE_NORMAL_WINDOWS.equals(strategy) && !EARLY_WINDOWS.equals(strategy)) {
            throw new BizException(ErrorCode.INVALID_PARAM, "strategy must be AVERAGE_NORMAL_WINDOWS or EARLY_WINDOWS");
        }
        List<Long> sessionIds = req == null || req.getSessionIds() == null ? List.of() : req.getSessionIds();
        if (sessionIds.isEmpty()) {
            sessionIds = sessionRepository.lambdaQuery().eq(SessionEntity::getUserId, userId)
                    .eq(SessionEntity::getStatus, "FINISHED").orderByDesc(SessionEntity::getCreatedAt).last("LIMIT 5")
                    .list().stream().map(SessionEntity::getId).toList();
            if (sessionIds.isEmpty()) {
                throw new BizException(ErrorCode.INVALID_PARAM, "no FINISHED session available; pass sessionIds explicitly");
            }
        }
        for (Long sid : sessionIds) {
            SessionEntity s = sessionRepository.getById(sid);
            if (s == null) {
                throw new BizException(ErrorCode.SESSION_NOT_FOUND, "session " + sid + " not found");
            }
            if (!userId.equals(s.getUserId())) {
                throw new BizException(ErrorCode.INVALID_PARAM, "session " + sid + " does not belong to user " + userId);
            }
        }
        List<AnalysisResultEntity> windows = analysisRepository.lambdaQuery()
                .in(AnalysisResultEntity::getSessionId, sessionIds)
                .and(w -> w.eq(AnalysisResultEntity::getLowConfidence, false).or().isNull(AnalysisResultEntity::getLowConfidence))
                .eq(AVERAGE_NORMAL_WINDOWS.equals(strategy), AnalysisResultEntity::getLabel, "NORMAL")
                .le(EARLY_WINDOWS.equals(strategy), AnalysisResultEntity::getElapsedSecond, 600)
                .list();
        if (windows.isEmpty()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "no qualifying windows in the selected sessions for strategy " + strategy);
        }
        BaselineEntity prev = latest(userId);
        BaselineEntity b = new BaselineEntity();
        b.setUserId(userId);
        b.setVersion(prev == null ? 1 : prev.getVersion() + 1);
        b.setStrategy(strategy);
        b.setSessionIds(String.join(",", sessionIds.stream().map(String::valueOf).toList()));
        b.setRms(SessionSummaryService.avg(windows, AnalysisResultEntity::getRms));
        b.setMdf(SessionSummaryService.avg(windows, AnalysisResultEntity::getMdf));
        b.setMultiPeakRatio(SessionSummaryService.avg(windows, AnalysisResultEntity::getMultiPeakRatio));
        b.setSymmetryIndex(SessionSummaryService.avg(windows, AnalysisResultEntity::getSymmetryIndex));
        b.setFatigueProbability(SessionSummaryService.avg(windows, AnalysisResultEntity::getFatigueProbability));
        b.setWindowCount(windows.size());
        baselineRepository.save(b);
        registry.refreshBaseline(userId);
        return toVO(b);
    }

    public BaselineComparisonVO compare(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        BaselineEntity b = s.getUserId() == null ? null : latest(s.getUserId());
        List<AnalysisResultEntity> recent = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .and(w -> w.eq(AnalysisResultEntity::getLowConfidence, false).or().isNull(AnalysisResultEntity::getLowConfidence))
                .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT " + COMPARISON_WINDOWS).list();
        Map<String, Object> current = metrics(recent);
        BaselineComparisonVO.BaselineComparisonVOBuilder vo = BaselineComparisonVO.builder().hasBaseline(b != null).current(current);
        if (b == null) {
            return vo.build();
        }
        return vo.baselineVersion(b.getVersion()).baseline(toVO(b).getMetrics())
                .rmsChangePercent(pct((Double) current.get("rms"), b.getRms()))
                .mdfChangePercent(pct((Double) current.get("mdf"), b.getMdf()))
                .multiPeakChangePercent(pct((Double) current.get("multiPeakRatio"), b.getMultiPeakRatio()))
                .symmetryChangePercent(pct((Double) current.get("symmetryIndex"), b.getSymmetryIndex()))
                .build();
    }

    public static Map<String, Object> metrics(List<AnalysisResultEntity> windows) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rms", Views.round(SessionSummaryService.avg(windows, AnalysisResultEntity::getRms), 5));
        m.put("mdf", Views.round(SessionSummaryService.avg(windows, AnalysisResultEntity::getMdf), 3));
        m.put("multiPeakRatio", Views.round(SessionSummaryService.avg(windows, AnalysisResultEntity::getMultiPeakRatio), 4));
        m.put("symmetryIndex", Views.round(SessionSummaryService.avg(windows, AnalysisResultEntity::getSymmetryIndex), 4));
        m.put("fatigueProbability", Views.round(SessionSummaryService.avg(windows, AnalysisResultEntity::getFatigueProbability), 4));
        m.put("windowCount", windows.size());
        return m;
    }

    public static Double pct(Double cur, Double base) {
        if (cur == null || base == null || Math.abs(base) < 1e-12) {
            return null;
        }
        return Views.round((cur - base) / Math.abs(base) * 100.0, 1);
    }

    public BaselineVO toVO(BaselineEntity b) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rms", Views.round(b.getRms(), 5));
        m.put("mdf", Views.round(b.getMdf(), 3));
        m.put("multiPeakRatio", Views.round(b.getMultiPeakRatio(), 4));
        m.put("symmetryIndex", Views.round(b.getSymmetryIndex(), 4));
        m.put("fatigueProbability", Views.round(b.getFatigueProbability(), 4));
        return BaselineVO.builder().baselineId(b.getId()).userId(b.getUserId()).version(b.getVersion()).strategy(b.getStrategy())
                .sessionIds(b.getSessionIds() == null || b.getSessionIds().isBlank() ? List.of() : Arrays.asList(b.getSessionIds().split(",")))
                .windowCount(b.getWindowCount()).createdAt(b.getCreatedAt()).metrics(m).build();
    }

    /** First-use calibration: once the running session has enough good NORMAL windows, build a provisional baseline. */
    public void autoCalibrate(Long userId, Long sessionId) {
        if (!calibrating.add(userId)) {
            return;
        }
        try {
            if (latest(userId) == null) {
                List<AnalysisResultEntity> w = goodNormalWindows(List.of(sessionId));
                if (w.size() >= CALIBRATION_WINDOWS) {
                    persist(userId, AUTO_CALIBRATION, List.of(sessionId), w);
                    log.info("Auto baseline calibrated: user={} session={} windows={}", userId, sessionId, w.size());
                }
            }
            registry.refreshBaseline(userId);
        } catch (Exception e) {
            log.warn("auto baseline calibration failed for user {}: {}", userId, e.getMessage());
        } finally {
            calibrating.remove(userId);
        }
    }

    /** After a session finishes, refine the baseline with the user's latest finished sessions. */
    public void refineAfterFinish(Long userId) {
        try {
            List<Long> ids = sessionRepository.lambdaQuery().eq(SessionEntity::getUserId, userId)
                    .eq(SessionEntity::getStatus, "FINISHED").orderByDesc(SessionEntity::getCreatedAt).last("LIMIT 5")
                    .list().stream().map(SessionEntity::getId).toList();
            List<AnalysisResultEntity> w = ids.isEmpty() ? List.of() : goodNormalWindows(ids);
            if (w.size() >= CALIBRATION_WINDOWS) {
                persist(userId, AVERAGE_NORMAL_WINDOWS, ids, w);
            }
        } catch (Exception e) {
            log.warn("baseline refinement failed for user {}: {}", userId, e.getMessage());
        }
    }

    private List<AnalysisResultEntity> goodNormalWindows(List<Long> sessionIds) {
        return analysisRepository.lambdaQuery()
                .in(AnalysisResultEntity::getSessionId, sessionIds)
                .and(w -> w.eq(AnalysisResultEntity::getLowConfidence, false).or().isNull(AnalysisResultEntity::getLowConfidence))
                .eq(AnalysisResultEntity::getLabel, "NORMAL")
                .list();
    }

    private void persist(Long userId, String strategy, List<Long> sessionIds, List<AnalysisResultEntity> windows) {
        BaselineEntity prev = latest(userId);
        BaselineEntity b = new BaselineEntity();
        b.setUserId(userId);
        b.setVersion(prev == null ? 1 : prev.getVersion() + 1);
        b.setStrategy(strategy);
        b.setSessionIds(String.join(",", sessionIds.stream().map(String::valueOf).toList()));
        b.setRms(SessionSummaryService.avg(windows, AnalysisResultEntity::getRms));
        b.setMdf(SessionSummaryService.avg(windows, AnalysisResultEntity::getMdf));
        b.setMultiPeakRatio(SessionSummaryService.avg(windows, AnalysisResultEntity::getMultiPeakRatio));
        b.setSymmetryIndex(SessionSummaryService.avg(windows, AnalysisResultEntity::getSymmetryIndex));
        b.setFatigueProbability(SessionSummaryService.avg(windows, AnalysisResultEntity::getFatigueProbability));
        b.setWindowCount(windows.size());
        baselineRepository.save(b);
        registry.refreshBaseline(userId);
    }

}
