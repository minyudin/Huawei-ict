package com.myoguard.controller;

import com.myoguard.application.DashboardService;
import com.myoguard.application.SystemService;
import com.myoguard.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** System health / info (21.1, 21.2; public) and dashboard summary (21.3). */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class SystemController {
    private final SystemService systemService;
    private final DashboardService dashboardService;

    @GetMapping("/system/health")
    public ApiResponse<Map<String, Object>> health() {
        return ApiResponse.ok(systemService.health());
    }

    @GetMapping("/system/info")
    public ApiResponse<Map<String, Object>> info() {
        return ApiResponse.ok(systemService.info());
    }

    @GetMapping("/dashboard/summary")
    public ApiResponse<Map<String, Object>> dashboard() {
        return ApiResponse.ok(dashboardService.summary());
    }
}
