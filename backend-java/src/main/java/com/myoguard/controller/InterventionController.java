package com.myoguard.controller;

import com.myoguard.application.InterventionService;
import com.myoguard.common.ApiResponse;
import com.myoguard.dto.InterventionRequest;
import com.myoguard.vo.InterventionComparisonVO;
import com.myoguard.vo.InterventionVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Interventions (section 15). */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class InterventionController {
    private final InterventionService interventionService;

    @PostMapping("/sessions/{sessionId}/interventions")
    public ApiResponse<InterventionVO> create(@PathVariable Long sessionId, @Valid @RequestBody InterventionRequest req) {
        return ApiResponse.ok(interventionService.create(sessionId, req));
    }

    @GetMapping("/sessions/{sessionId}/interventions")
    public ApiResponse<List<InterventionVO>> list(@PathVariable Long sessionId) {
        return ApiResponse.ok(interventionService.list(sessionId));
    }

    @PostMapping("/interventions/{interventionId}/start")
    public ApiResponse<InterventionVO> start(@PathVariable Long interventionId) {
        return ApiResponse.ok(interventionService.start(interventionId));
    }

    @PostMapping("/interventions/{interventionId}/complete")
    public ApiResponse<InterventionVO> complete(@PathVariable Long interventionId) {
        return ApiResponse.ok(interventionService.complete(interventionId));
    }

    @GetMapping("/interventions/{interventionId}/comparison")
    public ApiResponse<InterventionComparisonVO> comparison(@PathVariable Long interventionId) {
        return ApiResponse.ok(interventionService.comparison(interventionId));
    }
}
