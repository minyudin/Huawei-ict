package com.myoguard.controller;

import com.myoguard.application.DemoService;
import com.myoguard.common.ApiResponse;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** ADMIN: one-click demo account reset before a presentation. */
@RestController
@RequestMapping("/api/v1/admin/demo")
@RequiredArgsConstructor
public class DemoController {
    private final DemoService demoService;

    @Data
    public static class ResetRequest {
        private String username;
        private boolean startSimulation = true;
        private boolean resetConsent = true;
    }

    @PostMapping("/reset")
    public ApiResponse<Map<String, Object>> reset(@RequestBody(required = false) ResetRequest req) {
        ResetRequest r = req == null ? new ResetRequest() : req;
        return ApiResponse.ok(demoService.reset(r.getUsername(), r.isStartSimulation(), r.isResetConsent()));
    }
}
