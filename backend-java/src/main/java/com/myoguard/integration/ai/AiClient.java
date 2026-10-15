package com.myoguard.integration.ai;

import com.myoguard.integration.ai.dto.*;

import java.util.List;
import java.util.Map;

/**
 * Client for the Python AI engine (/internal/v1, contract section 23). Implementations throw
 * {@link com.myoguard.common.BizException} with codes 6001-6004 on failure.
 */
public interface AiClient {
    AiHealth health();

    PredictResponse predict(PredictRequest request);

    List<PredictResponse> predictBatch(List<PredictRequest> windows);

    Map<String, Object> preprocess(Map<String, Object> request);

    Map<String, Object> features(Map<String, Object> request);

    List<AiModelInfo> listModels();

    Map<String, Object> currentModel();

    Map<String, Object> model(String version);

    Map<String, Object> loadModel(String version, String modelPath);

    /** Long-running (cross-validation); uses the long read timeout. */
    Map<String, Object> evaluate(EvaluateRequest request);

    Map<String, Object> ablation(String version);

    List<AiDatasetInfo> datasets();

    SimulateResponse simulate(SimulateRequest request);
}
