package com.myoguard.controller;

import com.myoguard.application.DashboardService;
import com.myoguard.application.SystemService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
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
        // public (load balancer / smoke checks): service states only, details go with /system/info
        Map<String, Object> h = new LinkedHashMap<>(systemService.health());
        h.remove("details");
        return ApiResponse.ok(h);
    }

    @GetMapping("/system/info")
    public ApiResponse<Map<String, Object>> info() {
        CurrentUser u = UserContext.requireUser();
        if (!u.isAdmin()) {
            throw new BizException(ErrorCode.FORBIDDEN, "ADMIN role required");
        }
        Map<String, Object> m = new LinkedHashMap<>(systemService.info());
        m.put("serviceDetails", systemService.health().get("details"));
        return ApiResponse.ok(m);
    }

    @GetMapping("/dashboard/summary")
    public ApiResponse<Map<String, Object>> dashboard() {
        return ApiResponse.ok(dashboardService.summary());
    }
}
