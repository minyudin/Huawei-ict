package com.myoguard.controller;

import com.myoguard.application.ReportService;
import com.myoguard.common.ApiResponse;
import com.myoguard.vo.AiReportVO;
import com.myoguard.vo.SessionReportVO;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** Reports (section 16). */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ReportController {
    private final ReportService reportService;

    @GetMapping("/sessions/{sessionId}/report")
    public ApiResponse<SessionReportVO> sessionReport(@PathVariable Long sessionId) {
        return ApiResponse.ok(reportService.sessionReport(sessionId));
    }

    @PostMapping("/sessions/{sessionId}/report/ai-generate")
    public ApiResponse<AiReportVO> aiGenerate(@PathVariable Long sessionId) {
        return ApiResponse.ok(reportService.aiGenerate(sessionId));
    }

    @GetMapping("/reports/daily")
    public ApiResponse<Map<String, Object>> daily(@RequestParam(required = false) Long userId,
                                                  @RequestParam(required = false) String date) {
        return ApiResponse.ok(reportService.daily(userId, date));
    }

    @GetMapping("/reports/trend")
    public ApiResponse<Map<String, Object>> trend(@RequestParam(required = false) Long userId,
                                                  @RequestParam(defaultValue = "7d") String range) {
        return ApiResponse.ok(reportService.trend(userId, range));
    }
}
