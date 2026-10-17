package com.myoguard.application;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.config.JacksonConfig;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.InterventionEntity;
import com.myoguard.entity.RiskEventEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.SessionReportEntity;
import com.myoguard.integration.knowledge.dto.LlmReport;
import com.myoguard.integration.llm.LlmClient;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.AnalysisResultRepository.SessionStats;
import com.myoguard.repository.InterventionRepository;
import com.myoguard.repository.RiskEventRepository;
import com.myoguard.repository.SessionReportRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.vo.AiReportVO;
import com.myoguard.vo.AnalysisSummaryVO;
import com.myoguard.vo.BaselineComparisonVO;
import com.myoguard.vo.SessionReportVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

/**
 * Reports (contract section 16). Structured reports never depend on the LLM; key findings are produced by
 * deterministic rules. The AI report falls back to a Java template (generatedBy=TEMPLATE) when the
 * knowledge service is unavailable.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReportService {
    public static final String DISCLAIMER = "本报告用于健康管理辅助，不作为临床诊断依据。";

    private final AccessGuard guard;
    private final SessionRepository sessionRepository;
    private final AnalysisResultRepository analysisRepository;
    private final RiskEventRepository riskEventRepository;
    private final InterventionRepository interventionRepository;
    private final SessionReportRepository reportRepository;
    private final SessionSummaryService summaryService;
    private final BaselineService baselineService;
    private final SessionRuntimeRegistry registry;
    private final LlmClient llmClient;
    private final JsonCodec json;

    // ---------------------------------------------------------------- session report (16.1)

    public SessionReportVO sessionReport(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        List<AnalysisResultEntity> windows = summaryService.windows(sessionId);
        SessionRuntime rt = registry.get(sessionId);
        Double duration = rt != null ? Views.round(rt.elapsedSeconds(), 1) : s.getDurationSeconds();
        AnalysisSummaryVO sum = summaryService.summarize(windows, duration);
        List<RiskEventEntity> events = riskEventRepository.lambdaQuery().eq(RiskEventEntity::getSessionId, sessionId).list();
        List<InterventionEntity> ivs = interventionRepository.lambdaQuery().eq(InterventionEntity::getSessionId, sessionId)
                .orderByAsc(InterventionEntity::getCreatedAt).list();
        BaselineComparisonVO cmp = baselineService.compare(sessionId);

        List<Map<String, Object>> ivSummary = new ArrayList<>();
        for (InterventionEntity i : ivs) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("interventionId", i.getId());
            m.put("type", i.getType());
            m.put("title", i.getTitle());
            m.put("status", i.getStatus());
            m.put("source", i.getSource());
            m.put("createdElapsedSecond", i.getCreatedElapsedSecond());
            m.put("completedElapsedSecond", i.getCompletedElapsedSecond());
            ivSummary.add(m);
        }
        Map<String, Object> stages = new LinkedHashMap<>();
        for (String st : List.of("NORMAL", "STABLE", "MILD_FATIGUE", "FATIGUE_ACCUMULATION", "HIGH_RISK", "RECOVERY")) {
            stages.put(st, windows.stream().filter(a -> st.equals(a.getStage())).count());
        }
        return SessionReportVO.builder()
                .sessionId(sessionId).userId(s.getUserId()).status(s.getStatus()).protocol(s.getProtocol())
                .sourceType(s.getSourceType()).durationSeconds(duration).startTime(s.getStartTime()).endTime(s.getEndTime())
                .averageRisk(sum.getAverageRisk()).maxRisk(sum.getMaxRisk())
                .averageFatigueProbability(sum.getAverageFatigueProbability()).maxFatigueProbability(sum.getMaxFatigueProbability())
                .highRiskDurationSeconds(sum.getHighRiskDurationSeconds()).fatigueStartSecond(sum.getFatigueStartSecond())
                .averageRms(sum.getAverageRms()).averageMdf(sum.getAverageMdf()).averageMultiPeakRatio(sum.getAverageMultiPeakRatio())
                .windowCount(sum.getWindowCount()).lowConfidenceWindows(sum.getLowConfidenceWindows())
                .riskEventCount(events.size())
                .keyFindings(keyFindings(windows, sum, events.size(), ivs, cmp))
                .interventionSummary(ivSummary).stageDistribution(stages).baselineComparison(cmp)
                .disclaimer(DISCLAIMER).build();
    }

    /** Rule-based findings (Chinese). Compares the first and last 20 % of good-quality windows. */
    static List<String> keyFindings(List<AnalysisResultEntity> all, AnalysisSummaryVO sum, int eventCount,
                                    List<InterventionEntity> ivs, BaselineComparisonVO cmp) {
        List<String> out = new ArrayList<>();
        List<AnalysisResultEntity> valid = all.stream().filter(a -> !Boolean.TRUE.equals(a.getLowConfidence())).toList();
        if (valid.size() >= 5) {
            int k = Math.max(1, valid.size() / 5);
            List<AnalysisResultEntity> head = valid.subList(0, k);
            List<AnalysisResultEntity> tail = valid.subList(valid.size() - k, valid.size());
            Double mprH = SessionSummaryService.avg(head, AnalysisResultEntity::getMultiPeakRatio);
            Double mprT = SessionSummaryService.avg(tail, AnalysisResultEntity::getMultiPeakRatio);
            if (mprH != null && mprT != null && mprT > mprH * 1.2 && mprT - mprH > 0.02) {
                out.add(String.format("多峰事件比例上升（%.1f%% → %.1f%%），提示低频疲劳成分增加", mprH * 100, mprT * 100));
            }
            Double mdfH = SessionSummaryService.avg(head, AnalysisResultEntity::getMdf);
            Double mdfT = SessionSummaryService.avg(tail, AnalysisResultEntity::getMdf);
            if (mdfH != null && mdfT != null && mdfH > 0 && mdfT < mdfH * 0.95) {
                out.add(String.format("MDF 下降 %.1f%%（%.1f Hz → %.1f Hz），频谱向低频移动", (1 - mdfT / mdfH) * 100, mdfH, mdfT));
            }
            Double rmsH = SessionSummaryService.avg(head, AnalysisResultEntity::getRms);
            Double rmsT = SessionSummaryService.avg(tail, AnalysisResultEntity::getRms);
            if (rmsH != null && rmsT != null && rmsH > 0 && rmsT > rmsH * 1.1) {
                out.add(String.format("RMS 幅值上升 %.1f%%，肌肉募集增加", (rmsT / rmsH - 1) * 100));
            }
            Double pH = SessionSummaryService.avg(head, AnalysisResultEntity::getFatigueProbability);
            Double pT = SessionSummaryService.avg(tail, AnalysisResultEntity::getFatigueProbability);
            if (pH != null && pT != null && pT - pH > 0.2) {
                out.add(String.format("疲劳概率由 %.0f%% 升至 %.0f%%", pH * 100, pT * 100));
            }
        }
        Double l = SessionSummaryService.avg(valid, AnalysisResultEntity::getRmsLeft);
        Double r = SessionSummaryService.avg(valid, AnalysisResultEntity::getRmsRight);
        if (l != null && r != null && l > 0 && r > 0) {
            if (r > l * 1.1) out.add(String.format("右侧负荷高于左侧（RMS 高 %.0f%%），注意坐姿是否偏向右侧", (r / l - 1) * 100));
            else if (l > r * 1.1) out.add(String.format("左侧负荷高于右侧（RMS 高 %.0f%%），注意坐姿是否偏向左侧", (l / r - 1) * 100));
        }
        if (sum.getFatigueStartSecond() != null) {
            out.add(String.format("约在第 %.0f 分钟开始持续出现疲劳特征", sum.getFatigueStartSecond() / 60.0));
        }
        if (sum.getHighRiskDurationSeconds() != null && sum.getHighRiskDurationSeconds() > 0) {
            out.add(String.format("高风险状态累计约 %.1f 分钟", sum.getHighRiskDurationSeconds() / 60.0));
        }
        if (eventCount > 0) {
            long done = ivs.stream().filter(i -> "COMPLETED".equals(i.getStatus())).count();
            out.add(String.format("触发 %d 次高风险预警，完成干预 %d 次", eventCount, done));
        }
        if (cmp != null && cmp.isHasBaseline() && cmp.getMdfChangePercent() != null && cmp.getMdfChangePercent() < -10) {
            out.add(String.format("当前 MDF 低于个人基线 %.1f%%", -cmp.getMdfChangePercent()));
        }
        if (sum.getWindowCount() > 0 && sum.getLowConfidenceWindows() > sum.getWindowCount() * 0.1) {
            out.add(String.format("信号质量欠佳窗口占 %.0f%%，建议检查电极贴合", 100.0 * sum.getLowConfidenceWindows() / sum.getWindowCount()));
        }
        if (out.isEmpty()) {
            out.add(sum.getWindowCount() == 0 ? "暂无有效分析窗口" : "本次监测未见明显疲劳迹象");
        }
        return out;
    }

    // ---------------------------------------------------------------- daily / trend (16.2 / 16.3)

    public Map<String, Object> daily(Long userId, String date) {
        Long uid = userId == null ? guard.user().userId() : userId;
        guard.checkUser(uid);
        LocalDate d;
        try {
            d = date == null || date.isBlank() ? LocalDate.now(JacksonConfig.ZONE) : LocalDate.parse(date);
        } catch (DateTimeParseException e) {
            throw new BizException(ErrorCode.INVALID_PARAM, "date must be yyyy-MM-dd");
        }
        List<SessionEntity> sessions = sessionsBetween(uid, d.atStartOfDay(), d.plusDays(1).atStartOfDay());
        Map<Long, SessionStats> stats = analysisRepository.sessionStats(sessions.stream().map(SessionEntity::getId).toList());
        List<Map<String, Object>> rows = new ArrayList<>();
        for (SessionEntity s : sessions) {
            SessionStats st = stats.get(s.getId());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sessionId", s.getId());
            m.put("status", s.getStatus());
            m.put("sourceType", s.getSourceType());
            m.put("startTime", s.getStartTime());
            m.put("durationSeconds", s.getDurationSeconds());
            m.put("durationInDaySeconds", Views.round(durationWithin(s, d.atStartOfDay(), d.plusDays(1).atStartOfDay()), 1));
            m.put("averageRisk", st == null ? null : Views.round(st.avgRisk(), 1));
            m.put("maxRisk", st == null ? null : Views.round(st.maxRisk(), 1));
            m.put("averageFatigueProbability", st == null ? null : Views.round(st.avgProbability(), 4));
            rows.add(m);
        }
        Map<String, Object> out = aggregate(sessions, stats, d.atStartOfDay(), d.plusDays(1).atStartOfDay());
        out.put("userId", uid);
        out.put("date", d.toString());
        out.put("sessions", rows);
        out.put("keyFindings", dailyFindings(out));
        out.put("disclaimer", DISCLAIMER);
        return out;
    }

    private static List<String> dailyFindings(Map<String, Object> d) {
        List<String> f = new ArrayList<>();
        int n = ((Number) d.get("sessionCount")).intValue();
        if (n == 0) {
            f.add("当日暂无监测记录");
            return f;
        }
        double dur = d.get("totalDurationSeconds") instanceof Number x ? x.doubleValue() : 0;
        f.add(String.format("当日共监测 %d 次，累计约 %.0f 分钟", n, dur / 60));
        if (d.get("maxRisk") instanceof Number mr && mr.doubleValue() >= 61) {
            f.add(String.format("最高风险评分 %.0f，出现高风险状态", mr.doubleValue()));
        }
        long ev = ((Number) d.get("highRiskEvents")).longValue();
        if (ev > 0) {
            f.add(String.format("触发 %d 次高风险预警，完成干预 %s 次", ev, d.get("interventionsCompleted")));
        }
        if (d.get("averageRisk") instanceof Number ar && ar.doubleValue() <= 30) {
            f.add("整体风险较低，继续保持规律活动");
        }
        return f;
    }

    public Map<String, Object> trend(Long userId, String range) {
        Long uid = userId == null ? guard.user().userId() : userId;
        guard.checkUser(uid);
        int days = switch (range == null ? "7d" : range.toLowerCase()) {
            case "7d" -> 7;
            case "30d" -> 30;
            default -> throw new BizException(ErrorCode.INVALID_PARAM, "range must be 7d or 30d");
        };
        LocalDate today = LocalDate.now(JacksonConfig.ZONE);
        LocalDate from = today.minusDays(days - 1L);
        List<SessionEntity> sessions = sessionsBetween(uid, from.atStartOfDay(), today.plusDays(1).atStartOfDay());
        Map<Long, SessionStats> stats = analysisRepository.sessionStats(sessions.stream().map(SessionEntity::getId).toList());
        List<Map<String, Object>> points = new ArrayList<>();
        for (int i = 0; i < days; i++) {
            LocalDate d = from.plusDays(i);
            List<SessionEntity> day = sessions.stream().filter(s -> overlaps(s, d.atStartOfDay(), d.plusDays(1).atStartOfDay())).toList();
            Map<String, Object> p = aggregate(day, stats, d.atStartOfDay(), d.plusDays(1).atStartOfDay());
            p.put("date", d.toString());
            points.add(p);
        }
        Map<String, Object> out = aggregate(sessions, stats, from.atStartOfDay(), today.plusDays(1).atStartOfDay());
        out.put("userId", uid);
        out.put("range", days + "d");
        out.put("from", from.toString());
        out.put("to", today.toString());
        out.put("points", points);
        return out;
    }

    private List<SessionEntity> sessionsBetween(Long userId, LocalDateTime from, LocalDateTime to) {
        return sessionRepository.lambdaQuery().eq(SessionEntity::getUserId, userId)
                .lt(SessionEntity::getCreatedAt, to)
                .and(w -> w.ge(SessionEntity::getCreatedAt, from).or().ge(SessionEntity::getEndTime, from)
                        .or(x -> x.isNull(SessionEntity::getEndTime).in(SessionEntity::getStatus, "RUNNING", "PAUSED")))
                .orderByAsc(SessionEntity::getCreatedAt).list();
    }

    /** A session counts for a day when its span (created → ended, or still running) overlaps that day. */
    private static boolean overlaps(SessionEntity s, LocalDateTime from, LocalDateTime to) {
        if (s.getCreatedAt() == null || !s.getCreatedAt().isBefore(to)) {
            return false;
        }
        if (s.getEndTime() != null) {
            return !s.getEndTime().isBefore(from);
        }
        return !s.getCreatedAt().isBefore(from) || "RUNNING".equals(s.getStatus()) || "PAUSED".equals(s.getStatus());
    }

    /**
     * Part of the session's (virtual) duration that falls inside [from, to): the duration is split in proportion to
     * the wall-clock span start → end (or now, while still running), so a session across midnight counts on both days.
     */
    static double durationWithin(SessionEntity s, LocalDateTime from, LocalDateTime to) {
        double total = s.getDurationSeconds() == null ? 0 : s.getDurationSeconds();
        LocalDateTime start = s.getStartTime() != null ? s.getStartTime() : s.getCreatedAt();
        if (start == null || total <= 0) {
            return total;
        }
        LocalDateTime end = s.getEndTime() != null ? s.getEndTime() : LocalDateTime.now(JacksonConfig.ZONE);
        long span = java.time.Duration.between(start, end).toMillis();
        if (span <= 0) {
            return !start.isBefore(from) && start.isBefore(to) ? total : 0;
        }
        LocalDateTime a = start.isAfter(from) ? start : from;
        LocalDateTime b = end.isBefore(to) ? end : to;
        long overlap = Math.max(0, java.time.Duration.between(a, b).toMillis());
        return total * Math.min(1.0, overlap / (double) span);
    }

    private Map<String, Object> aggregate(List<SessionEntity> sessions, Map<Long, SessionStats> stats, LocalDateTime from, LocalDateTime to) {
        double dur = 0, riskSum = 0, pSum = 0;
        long riskN = 0;
        Double maxRisk = null;
        for (SessionEntity s : sessions) {
            dur += durationWithin(s, from, to);
            SessionStats st = stats.get(s.getId());
            if (st != null && st.windows() > 0 && st.avgRisk() != null) {
                riskSum += st.avgRisk() * st.windows();
                pSum += (st.avgProbability() == null ? 0 : st.avgProbability()) * st.windows();
                riskN += st.windows();
                if (st.maxRisk() != null && (maxRisk == null || st.maxRisk() > maxRisk)) maxRisk = st.maxRisk();
            }
        }
        List<Long> ids = sessions.stream().map(SessionEntity::getId).toList();
        long events = ids.isEmpty() ? 0 : riskEventRepository.lambdaQuery().in(RiskEventEntity::getSessionId, ids).count();
        long done = ids.isEmpty() ? 0 : interventionRepository.lambdaQuery().in(InterventionEntity::getSessionId, ids)
                .eq(InterventionEntity::getStatus, "COMPLETED").count();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sessionCount", sessions.size());
        m.put("totalDurationSeconds", Views.round(dur, 1));
        m.put("averageRisk", riskN == 0 ? null : Views.round(riskSum / riskN, 1));
        m.put("maxRisk", Views.round(maxRisk, 1));
        m.put("averageFatigueProbability", riskN == 0 ? null : Views.round(pSum / riskN, 4));
        m.put("highRiskEvents", events);
        m.put("interventionsCompleted", done);
        m.put("interventionCount", ids.isEmpty() ? 0 : interventionRepository.lambdaQuery().in(InterventionEntity::getSessionId, ids).count());
        return m;
    }

    // ---------------------------------------------------------------- AI report (16.4)

    @SuppressWarnings("unchecked")
    public AiReportVO aiGenerate(Long sessionId) {
        SessionReportVO report = sessionReport(sessionId);
        Map<String, Object> payload = json.mapper().convertValue(report, Map.class);
        String text;
        String by;
        try {
            LlmReport r = llmClient.generateReport(payload);
            text = r.getText();
            by = r.getGeneratedBy() == null ? "HUAWEI_LLM" : r.getGeneratedBy();
        } catch (BizException e) {
            log.warn("[{}] LLM report unavailable for session {}, using template: {}", e.getErrorCode().getCode(), sessionId, e.getMessage());
            text = templateText(report);
            by = "TEMPLATE";
        }
        SessionReportEntity e = new SessionReportEntity();
        e.setSessionId(sessionId);
        e.setReportType("AI_TEXT");
        e.setContent(text);
        e.setGeneratedBy(by);
        e.setCreatedBy(guard.user().userId());
        reportRepository.save(e);
        return AiReportVO.builder().sessionId(sessionId).text(text).generatedBy(by).disclaimer(DISCLAIMER)
                .generatedAt(e.getCreatedAt()).build();
    }

    static String templateText(SessionReportVO r) {
        StringBuilder sb = new StringBuilder();
        double minutes = r.getDurationSeconds() == null ? 0 : r.getDurationSeconds() / 60.0;
        sb.append(String.format("本次监测持续约 %.0f 分钟，共分析 %d 个窗口", minutes, r.getWindowCount()));
        if (r.getAverageRisk() != null) {
            sb.append(String.format("，平均风险评分 %.0f，最高 %.0f", r.getAverageRisk(), r.getMaxRisk() == null ? 0 : r.getMaxRisk()));
        }
        if (r.getAverageFatigueProbability() != null) {
            sb.append(String.format("，平均疲劳概率 %.0f%%", r.getAverageFatigueProbability() * 100));
        }
        sb.append("。");
        if (r.getFatigueStartSecond() != null) {
            sb.append(String.format("腰部肌肉约在第 %.0f 分钟起持续出现疲劳特征。", r.getFatigueStartSecond() / 60.0));
        }
        if (r.getHighRiskDurationSeconds() != null && r.getHighRiskDurationSeconds() > 0) {
            sb.append(String.format("高风险状态累计约 %.1f 分钟，共触发 %d 次预警。", r.getHighRiskDurationSeconds() / 60.0, r.getRiskEventCount()));
        }
        if (r.getKeyFindings() != null && !r.getKeyFindings().isEmpty()) {
            sb.append("主要发现：").append(String.join("；", r.getKeyFindings())).append("。");
        }
        if (r.getMaxRisk() != null && r.getMaxRisk() >= 61) {
            sb.append("建议每 30–45 分钟起身活动 3–5 分钟，进行腰背伸展，并注意保持坐姿对称。");
        } else {
            sb.append("整体负荷可控，建议继续保持规律的久坐间歇活动。");
        }
        return sb.toString();
    }
}
