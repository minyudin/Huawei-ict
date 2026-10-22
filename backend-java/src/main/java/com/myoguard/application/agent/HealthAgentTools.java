package com.myoguard.application.agent;

import com.myoguard.application.BaselineService;
import com.myoguard.application.MonitoringQueryService;
import com.myoguard.application.ReportService;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.JacksonConfig;
import com.myoguard.entity.InterventionEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.InterventionRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.vo.AnalysisSummaryVO;
import com.myoguard.vo.BaselineVO;
import com.myoguard.vo.RealtimeVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Read-only health tools of the agent. Every tool runs as the user in {@code UserContext} (the signed-in user, or the
 * user an AgentArts call names), so the normal access rules apply. Each returns a one-paragraph Chinese summary for
 * the language model plus structured data for an AgentArts tool response.
 *
 * <p>The in-app assistant uses {@link #plan} to pick tools from the question, then answers from their results; an
 * AgentArts agent calls the same tools over /api/v1/agent-tools (see deploy/agentarts/).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class HealthAgentTools {
    public record ToolSpec(String name, String title, String description, boolean needsSession) {
    }

    public record ToolResult(String name, String title, String summary, Object data) {
    }

    public static final List<ToolSpec> TOOLS = List.of(
            new ToolSpec("compare_days", "今天与昨天对比", "今天和昨天各自的监测次数、累计时长、平均和最高风险分、高风险预警与完成干预次数", false),
            new ToolSpec("weekly_trend", "近 7 天趋势", "近 7 天每天的平均 / 最高风险分和监测次数，以及风险最高的一天", false),
            new ToolSpec("baseline", "个人基线", "用户的个人肌电基线（MDF、多峰比例、RMS、疲劳概率），用来判断偏离程度", false),
            new ToolSpec("interventions", "近期干预", "近 7 天的干预建议与完成情况", false),
            new ToolSpec("recent_sessions", "近期会话", "最近 10 次监测会话的时间、时长、数据来源和最新风险分", false),
            new ToolSpec("session_status", "当前会话", "指定会话的实时状态：久坐时长、疲劳概率、风险分、疲劳阶段、信号质量、MDF", true));

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("MM-dd HH:mm");
    private static final int MAX_TOOLS = 4;

    private final ReportService reports;
    private final BaselineService baselines;
    private final MonitoringQueryService monitoring;
    private final InterventionRepository interventionRepository;
    private final SessionRepository sessionRepository;
    private final AccessGuard guard;

    // ---------------------------------------------------------------- planning

    private static boolean has(String text, String regex) {
        return Pattern.compile(regex).matcher(text).find();
    }

    /** Tools worth calling for this question (at most four, in the order their results are shown). */
    public List<String> plan(String question, Long sessionId) {
        String q = question == null ? "" : question;
        Set<String> t = new LinkedHashSet<>();
        if (sessionId != null) t.add("session_status");
        if (has(q, "今天|昨天|今日|昨日|对比|比较|为什么|为啥|怎么.{0,4}(高|低)|升高|变高|降低|变低")) t.add("compare_days");
        if (has(q, "趋势|这周|本周|最近|近几天|一周|7 ?天|七天|这几天|每天")) t.add("weekly_trend");
        if (has(q, "基线|平时|正常水平|偏离|和以前|跟以前")) t.add("baseline");
        if (has(q, "干预|拉伸|起身|活动|休息|动作|计划|建议|怎么办|缓解|改善")) t.add("interventions");
        if (has(q, "会话|记录|几次|多少次|监测了|上次|上一次")) t.add("recent_sessions");
        boolean onlySession = t.isEmpty() || (t.size() == 1 && t.contains("session_status"));
        if (onlySession && has(q, "我|我的|自己")) {
            t.add("compare_days");
            t.add("baseline");
        }
        return t.stream().limit(MAX_TOOLS).toList();
    }

    /** Runs the tools; a failing tool is reported in its summary instead of failing the whole answer. */
    public List<ToolResult> runAll(List<String> names, Long userId, Long sessionId) {
        List<ToolResult> out = new ArrayList<>();
        for (String n : names) {
            try {
                out.add(run(n, userId, sessionId));
            } catch (Exception e) {
                log.debug("agent tool {} failed: {}", n, e.getMessage());
                out.add(new ToolResult(n, titleOf(n), "暂时取不到这项数据。", null));
            }
        }
        return out;
    }

    /** Context block for the language model. */
    public static String context(List<ToolResult> results) {
        if (results.isEmpty()) return null;
        StringBuilder sb = new StringBuilder("以下是用户本人的监测数据，由系统工具查询得到；回答时请引用这些数字说明原因，并给出可执行的建议。"
                + "如果数据来源是仿真，请如实说明。\n");
        for (ToolResult r : results) {
            sb.append("【").append(r.title()).append("】").append(r.summary()).append('\n');
        }
        return sb.toString();
    }

    public static String titleOf(String name) {
        return TOOLS.stream().filter(t -> t.name().equals(name)).map(ToolSpec::title).findFirst().orElse(name);
    }

    public ToolResult run(String name, Long userId, Long sessionId) {
        return switch (name) {
            case "compare_days" -> compareDays(userId);
            case "weekly_trend" -> weeklyTrend(userId);
            case "baseline" -> baseline(userId);
            case "interventions" -> interventions(userId);
            case "recent_sessions" -> recentSessions(userId);
            case "session_status" -> sessionStatus(sessionId);
            default -> throw new BizException(ErrorCode.INVALID_PARAM, "unknown tool " + name);
        };
    }

    // ---------------------------------------------------------------- tools

    private ToolResult compareDays(Long userId) {
        LocalDate today = LocalDate.now(JacksonConfig.ZONE);
        Map<String, Object> t = reports.daily(userId, today.toString());
        Map<String, Object> y = reports.daily(userId, today.minusDays(1).toString());
        StringBuilder s = new StringBuilder();
        s.append("今天").append(dayText(t)).append("；昨天").append(dayText(y)).append("。");
        Double ta = num(t.get("averageRisk"));
        Double ya = num(y.get("averageRisk"));
        if (ta != null && ya != null) {
            double d = ta - ya;
            s.append(Math.abs(d) < 1 ? "两天平均风险基本持平。" : String.format("今天平均风险比昨天%s %.0f 分。", d > 0 ? "高" : "低", Math.abs(d)));
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("today", dayData(t));
        data.put("yesterday", dayData(y));
        return new ToolResult("compare_days", titleOf("compare_days"), s.toString(), data);
    }

    private static String dayText(Map<String, Object> d) {
        int n = num(d.get("sessionCount")) == null ? 0 : num(d.get("sessionCount")).intValue();
        if (n == 0) return "没有监测记录";
        return String.format("监测 %d 次、累计约 %s 分钟，平均风险 %s、最高 %s，高风险预警 %s 次，完成干预 %s 次",
                n, f0(minutes(d.get("totalDurationSeconds"))), f0(num(d.get("averageRisk"))), f0(num(d.get("maxRisk"))),
                f0(num(d.get("highRiskEvents"))), f0(num(d.get("interventionsCompleted"))));
    }

    private static Map<String, Object> dayData(Map<String, Object> d) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (String k : List.of("date", "sessionCount", "totalDurationSeconds", "averageRisk", "maxRisk",
                "averageFatigueProbability", "highRiskEvents", "interventionsCompleted")) {
            m.put(k, d.get(k));
        }
        return m;
    }

    @SuppressWarnings("unchecked")
    private ToolResult weeklyTrend(Long userId) {
        Map<String, Object> tr = reports.trend(userId, "7d");
        List<Map<String, Object>> points = (List<Map<String, Object>>) tr.getOrDefault("points", List.of());
        List<Map<String, Object>> days = new ArrayList<>();
        Map<String, Object> worst = null;
        int active = 0;
        for (Map<String, Object> p : points) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("date", p.get("date"));
            m.put("sessionCount", p.get("sessionCount"));
            m.put("averageRisk", p.get("averageRisk"));
            m.put("maxRisk", p.get("maxRisk"));
            days.add(m);
            Double c = num(p.get("sessionCount"));
            if (c != null && c > 0) active++;
            Double mr = num(p.get("maxRisk"));
            if (mr != null && (worst == null || mr > num(worst.get("maxRisk")))) worst = p;
        }
        String s;
        if (active == 0) {
            s = "近 7 天没有监测记录。";
        } else {
            s = String.format("近 7 天有 %d 天做了监测，共 %s 次，平均风险 %s、最高 %s", active, f0(num(tr.get("sessionCount"))),
                    f0(num(tr.get("averageRisk"))), f0(num(tr.get("maxRisk"))));
            if (worst != null) s += String.format("；风险最高的一天是 %s（最高 %s）", worst.get("date"), f0(num(worst.get("maxRisk"))));
            s += "。";
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("averageRisk", tr.get("averageRisk"));
        data.put("maxRisk", tr.get("maxRisk"));
        data.put("sessionCount", tr.get("sessionCount"));
        data.put("days", days);
        return new ToolResult("weekly_trend", titleOf("weekly_trend"), s, data);
    }

    private ToolResult baseline(Long userId) {
        BaselineVO b = baselines.get(userId);
        if (b == null || b.getMetrics() == null) {
            return new ToolResult("baseline", titleOf("baseline"), "还没有个人基线（完成几次状态良好的监测后会自动建立）。", null);
        }
        Map<String, Object> m = b.getMetrics();
        Double mdf = num(m.get("mdf"));
        Double mp = num(m.get("multiPeakRatio"));
        Double fp = num(m.get("fatigueProbability"));
        String s = String.format("第 %s 版基线，基于 %s 个分析窗口：MDF %s Hz、多峰比例 %s%%、疲劳概率 %s%%。MDF 低于基线、多峰比例高于基线，说明肌肉更疲劳。",
                b.getVersion(), b.getWindowCount(), f1(mdf), f1(mp == null ? null : mp * 100), f0(fp == null ? null : fp * 100));
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("version", b.getVersion());
        data.put("windowCount", b.getWindowCount());
        data.put("createdAt", b.getCreatedAt());
        data.put("metrics", m);
        return new ToolResult("baseline", titleOf("baseline"), s, data);
    }

    private ToolResult interventions(Long userId) {
        LocalDateTime from = LocalDateTime.now(JacksonConfig.ZONE).minusDays(7);
        List<InterventionEntity> list = interventionRepository.lambdaQuery().eq(InterventionEntity::getUserId, userId)
                .ge(InterventionEntity::getCreatedAt, from).orderByDesc(InterventionEntity::getCreatedAt).last("LIMIT 20").list();
        if (list.isEmpty()) {
            return new ToolResult("interventions", titleOf("interventions"), "近 7 天没有干预建议。", List.of());
        }
        long done = list.stream().filter(i -> "COMPLETED".equals(i.getStatus())).count();
        long open = list.stream().filter(i -> "SUGGESTED".equals(i.getStatus()) || "IN_PROGRESS".equals(i.getStatus())).count();
        InterventionEntity last = list.get(0);
        String s = String.format("近 7 天有 %d 条干预建议，完成 %d 条，未完成 %d 条；最近一条是「%s」（%s，%s）。",
                list.size(), done, open, last.getTitle(), statusText(last.getStatus()),
                last.getCreatedAt() == null ? "时间未知" : last.getCreatedAt().format(TIME));
        List<Map<String, Object>> data = new ArrayList<>();
        for (InterventionEntity i : list) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("title", i.getTitle());
            m.put("type", i.getType());
            m.put("status", i.getStatus());
            m.put("durationMinutes", i.getDurationMinutes());
            m.put("createdAt", i.getCreatedAt());
            m.put("completedAt", i.getCompletedAt());
            data.add(m);
        }
        return new ToolResult("interventions", titleOf("interventions"), s, data);
    }

    private ToolResult recentSessions(Long userId) {
        List<SessionEntity> list = sessionRepository.lambdaQuery().eq(SessionEntity::getUserId, userId)
                .orderByDesc(SessionEntity::getCreatedAt).last("LIMIT 10").list();
        if (list.isEmpty()) {
            return new ToolResult("recent_sessions", titleOf("recent_sessions"), "还没有监测会话。", List.of());
        }
        List<String> parts = new ArrayList<>();
        List<Map<String, Object>> data = new ArrayList<>();
        for (SessionEntity s : list) {
            if (parts.size() < 5) {
                parts.add(String.format("%s 约 %s 分钟，最新风险 %s%s", s.getCreatedAt() == null ? "" : s.getCreatedAt().format(TIME),
                        f0(minutes(s.getDurationSeconds())), f0(s.getLatestRiskScore()),
                        "SIMULATION".equals(s.getSourceType()) ? "（仿真）" : ""));
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sessionId", String.valueOf(s.getId()));
            m.put("title", s.getTitle());
            m.put("status", s.getStatus());
            m.put("sourceType", s.getSourceType());
            m.put("createdAt", s.getCreatedAt());
            m.put("durationSeconds", s.getDurationSeconds());
            m.put("latestRiskScore", s.getLatestRiskScore());
            m.put("latestRiskLevel", s.getLatestRiskLevel());
            data.add(m);
        }
        String s = String.format("最近 %d 次会话：%s。", list.size(), String.join("；", parts));
        return new ToolResult("recent_sessions", titleOf("recent_sessions"), s, data);
    }

    private ToolResult sessionStatus(Long sessionId) {
        if (sessionId == null) {
            return new ToolResult("session_status", titleOf("session_status"), "没有指定会话。", null);
        }
        guard.session(sessionId);
        RealtimeVO rt = monitoring.realtime(sessionId);
        AnalysisSummaryVO sum = monitoring.summary(sessionId);
        StringBuilder sb = new StringBuilder("会话状态 ").append(rt.getStatus());
        if (rt.getElapsedSeconds() != null) sb.append(String.format("，已久坐约 %.0f 分钟", rt.getElapsedSeconds() / 60));
        if (rt.getFatigueProbability() != null) sb.append(String.format("，最新疲劳概率 %.0f%%", rt.getFatigueProbability() * 100));
        if (rt.getRiskScore() != null) sb.append(String.format("，风险评分 %.0f（%s）", rt.getRiskScore(), rt.getRiskLevel()));
        if (rt.getStage() != null) sb.append("，疲劳阶段 ").append(rt.getStage());
        if (rt.getSignalQuality() != null) sb.append(String.format("，信号质量 SQI %.0f", rt.getSignalQuality()));
        if (sum.getAverageMdf() != null) sb.append(String.format("；平均 MDF %.1f Hz", sum.getAverageMdf()));
        if (sum.getAverageMultiPeakRatio() != null) sb.append(String.format("，平均多峰比例 %.1f%%", sum.getAverageMultiPeakRatio() * 100));
        if (sum.getFatigueStartSecond() != null) sb.append(String.format("，约第 %.0f 分钟开始出现疲劳", sum.getFatigueStartSecond() / 60));
        sb.append("。");
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("sessionId", String.valueOf(sessionId));
        data.put("status", rt.getStatus());
        data.put("elapsedSeconds", rt.getElapsedSeconds());
        data.put("fatigueProbability", rt.getFatigueProbability());
        data.put("riskScore", rt.getRiskScore());
        data.put("riskLevel", rt.getRiskLevel());
        data.put("stage", rt.getStage());
        data.put("signalQuality", rt.getSignalQuality());
        data.put("averageMdf", sum.getAverageMdf());
        data.put("averageMultiPeakRatio", sum.getAverageMultiPeakRatio());
        return new ToolResult("session_status", titleOf("session_status"), sb.toString(), data);
    }

    // ---------------------------------------------------------------- helpers

    private static Double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : null;
    }

    private static Double minutes(Object seconds) {
        Double s = num(seconds);
        return s == null ? null : s / 60.0;
    }

    private static String f0(Double v) {
        return v == null ? "—" : String.format("%.0f", v);
    }

    private static String f1(Double v) {
        return v == null ? "—" : String.format("%.1f", v);
    }

    private static String statusText(String s) {
        return switch (s == null ? "" : s) {
            case "SUGGESTED" -> "未开始";
            case "IN_PROGRESS" -> "进行中";
            case "COMPLETED" -> "已完成";
            case "EXPIRED" -> "已过期";
            case "CANCELLED" -> "已取消";
            default -> s;
        };
    }
}
