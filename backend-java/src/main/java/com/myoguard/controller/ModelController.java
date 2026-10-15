package com.myoguard.controller;

import com.myoguard.application.ModelService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.ModelCompareRequest;
import com.myoguard.dto.ModelRegisterRequest;
import com.myoguard.vo.ModelVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Model center (section 19). */
@RestController
@RequestMapping("/api/v1/models")
@RequiredArgsConstructor
public class ModelController {
    private final ModelService modelService;

    @GetMapping
    public ApiResponse<PageResult<ModelVO>> list(@RequestParam(defaultValue = "1") long page,
                                                 @RequestParam(defaultValue = "20") long pageSize) {
        return ApiResponse.ok(modelService.list(page, pageSize));
    }

    @PostMapping
    public ApiResponse<ModelVO> register(@Valid @RequestBody ModelRegisterRequest req) {
        return ApiResponse.ok(modelService.register(req));
    }

    /** Re-sync the registry from Python GET /internal/v1/models (extension). */
    @PostMapping("/sync")
    public ApiResponse<Map<String, Object>> sync() {
        return ApiResponse.ok(modelService.syncOnDemand());
    }

    @PostMapping("/compare")
    public ApiResponse<List<Map<String, Object>>> compare(@Valid @RequestBody ModelCompareRequest req) {
        return ApiResponse.ok(modelService.compare(req.getModelIds()));
    }

    @GetMapping("/{modelId}")
    public ApiResponse<ModelVO> detail(@PathVariable Long modelId) {
        return ApiResponse.ok(modelService.detail(modelId));
    }

    @PostMapping("/{modelId}/production")
    public ApiResponse<ModelVO> production(@PathVariable Long modelId) {
        return ApiResponse.ok(modelService.setProduction(modelId));
    }

    @PostMapping("/{modelId}/rollback")
    public ApiResponse<ModelVO> rollback(@PathVariable Long modelId) {
        return ApiResponse.ok(modelService.rollback(modelId));
    }
}
