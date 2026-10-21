package com.myoguard.controller;

import com.myoguard.application.ForecastService;
import com.myoguard.application.ResearchService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.DatasetRequest;
import com.myoguard.dto.EvaluateModelRequest;
import com.myoguard.dto.ExperimentRequest;
import com.myoguard.vo.AnalysisVO;
import com.myoguard.vo.DatasetVO;
import com.myoguard.vo.ExperimentVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Research center (section 18); RESEARCHER / ADMIN only. */
@RestController
@RequestMapping("/api/v1/research")
@RequiredArgsConstructor
public class ResearchController {
    private final ResearchService researchService;
    private final ForecastService forecastService;

    /** Pangu forecast training CSV (UTF-8, no BOM), see docs/MyoGuard_盘古预测接入说明.md. */
    @GetMapping("/forecast-dataset.csv")
    public void forecastDataset(@RequestParam(defaultValue = "SIMULATION") String sourceType,
                                jakarta.servlet.http.HttpServletResponse res) throws java.io.IOException {
        byte[] body = forecastService.exportCsv(sourceType).getBytes(java.nio.charset.StandardCharsets.UTF_8);
        res.setContentType("text/csv;charset=UTF-8");
        res.setHeader("Content-Disposition", "attachment; filename=myoguard_forecast_" + sourceType.toLowerCase() + ".csv");
        res.setContentLength(body.length);
        res.getOutputStream().write(body);
    }

    @GetMapping("/experiments")
    public ApiResponse<PageResult<ExperimentVO>> experiments(@RequestParam(defaultValue = "1") long page,
                                                             @RequestParam(defaultValue = "20") long pageSize) {
        return ApiResponse.ok(researchService.listExperiments(page, pageSize));
    }

    @PostMapping("/experiments")
    public ApiResponse<ExperimentVO> createExperiment(@Valid @RequestBody ExperimentRequest req) {
        return ApiResponse.ok(researchService.createExperiment(req));
    }

    @GetMapping("/experiments/{experimentId}")
    public ApiResponse<ExperimentVO> experiment(@PathVariable Long experimentId) {
        return ApiResponse.ok(researchService.experimentDetail(experimentId));
    }

    @PutMapping("/experiments/{experimentId}")
    public ApiResponse<ExperimentVO> updateExperiment(@PathVariable Long experimentId, @Valid @RequestBody ExperimentRequest req) {
        return ApiResponse.ok(researchService.updateExperiment(experimentId, req));
    }

    @DeleteMapping("/experiments/{experimentId}")
    public ApiResponse<Void> deleteExperiment(@PathVariable Long experimentId) {
        researchService.deleteExperiment(experimentId);
        return ApiResponse.ok();
    }

    @GetMapping("/sessions/{sessionId}/features")
    public ApiResponse<List<AnalysisVO>> features(@PathVariable Long sessionId,
                                                  @RequestParam(required = false) Long windowStart,
                                                  @RequestParam(required = false) Long windowEnd) {
        return ApiResponse.ok(researchService.features(sessionId, windowStart, windowEnd));
    }

    @GetMapping("/models/{modelId}/evaluation")
    public ApiResponse<Map<String, Object>> evaluation(@PathVariable Long modelId) {
        return ApiResponse.ok(researchService.evaluation(modelId));
    }

    /** Triggers Python cross-validation; waits up to ~170 s and returns the evaluation (or status RUNNING). */
    @PostMapping("/models/{modelId}/evaluate")
    public ApiResponse<Map<String, Object>> evaluate(@PathVariable Long modelId,
                                                     @Valid @RequestBody(required = false) EvaluateModelRequest req) {
        return ApiResponse.ok(researchService.evaluate(modelId, req));
    }

    @GetMapping("/models/{modelId}/ablation")
    public ApiResponse<Map<String, Object>> ablation(@PathVariable Long modelId) {
        return ApiResponse.ok(researchService.ablation(modelId));
    }

    @GetMapping("/overview")
    public ApiResponse<Map<String, Object>> overview() {
        return ApiResponse.ok(researchService.overview());
    }

    @GetMapping("/datasets")
    public ApiResponse<List<DatasetVO>> datasets() {
        return ApiResponse.ok(researchService.datasets());
    }

    @PostMapping("/datasets")
    public ApiResponse<DatasetVO> createDataset(@Valid @RequestBody DatasetRequest req) {
        return ApiResponse.ok(researchService.createDataset(req));
    }

    @GetMapping("/datasets/{datasetId}")
    public ApiResponse<DatasetVO> dataset(@PathVariable Long datasetId) {
        return ApiResponse.ok(researchService.dataset(datasetId));
    }
}
