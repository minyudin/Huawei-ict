package com.myoguard.controller;

import com.myoguard.application.BaselineService;
import com.myoguard.application.ForecastService;
import com.myoguard.application.MonitoringQueryService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.vo.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Realtime (9), analysis (10), signal quality (11), baseline comparison (12.3), fatigue timeline (13), risk (14). */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class MonitoringController {
    private final MonitoringQueryService monitoring;
    private final BaselineService baselineService;
    private final ForecastService forecastService;

    @GetMapping("/sessions/{sessionId}/realtime")
    public ApiResponse<RealtimeVO> realtime(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.realtime(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/analysis")
    public ApiResponse<PageResult<AnalysisVO>> analysis(@PathVariable Long sessionId,
                                                        @RequestParam(required = false) String startTime,
                                                        @RequestParam(required = false) String endTime,
                                                        @RequestParam(defaultValue = "1") long page,
                                                        @RequestParam(defaultValue = "100") long pageSize) {
        return ApiResponse.ok(monitoring.analysis(sessionId, startTime, endTime, page, pageSize));
    }

    @GetMapping("/sessions/{sessionId}/analysis/latest")
    public ApiResponse<AnalysisVO> latestAnalysis(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.latestAnalysis(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/analysis/summary")
    public ApiResponse<AnalysisSummaryVO> summary(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.summary(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/signal-quality/latest")
    public ApiResponse<SignalQualityVO> latestSignalQuality(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.latestSignalQuality(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/signal-quality/timeline")
    public ApiResponse<Map<String, Object>> signalQualityTimeline(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.signalQualityTimeline(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/baseline-comparison")
    public ApiResponse<BaselineComparisonVO> baselineComparison(@PathVariable Long sessionId) {
        return ApiResponse.ok(baselineService.compare(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/fatigue-timeline")
    public ApiResponse<Map<String, Object>> fatigueTimeline(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.fatigueTimeline(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/risk/latest")
    public ApiResponse<RiskVO> latestRisk(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.latestRisk(sessionId));
    }

    /** Pangu forecast "minutes until high risk"; available=false with a reason when not configured / validated. */
    @GetMapping("/sessions/{sessionId}/risk/forecast")
    public ApiResponse<Map<String, Object>> riskForecast(@PathVariable Long sessionId) {
        return ApiResponse.ok(forecastService.forecast(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/risk/timeline")
    public ApiResponse<Map<String, Object>> riskTimeline(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.riskTimeline(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/risk-events")
    public ApiResponse<List<RiskEventVO>> riskEvents(@PathVariable Long sessionId) {
        return ApiResponse.ok(monitoring.riskEvents(sessionId));
    }

    @GetMapping("/risk-events/{riskEventId}")
    public ApiResponse<RiskEventVO> riskEvent(@PathVariable Long riskEventId) {
        return ApiResponse.ok(monitoring.riskEvent(riskEventId));
    }
}
