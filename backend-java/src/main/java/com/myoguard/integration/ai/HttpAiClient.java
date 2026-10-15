package com.myoguard.integration.ai;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.ai.dto.*;
import com.myoguard.integration.http.HttpClients;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

@Component
public class HttpAiClient implements AiClient {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP = new ParameterizedTypeReference<>() {
    };
    private final RestClient client;
    private final RestClient longClient;
    private final RestClient healthClient;

    public HttpAiClient(MyoGuardProperties props) {
        MyoGuardProperties.Ai ai = props.getAi();
        this.client = HttpClients.create(ai.getBaseUrl(), ai.getConnectTimeoutMs(), ai.getReadTimeoutMs());
        this.longClient = HttpClients.create(ai.getBaseUrl(), ai.getConnectTimeoutMs(), ai.getLongReadTimeoutMs());
        this.healthClient = HttpClients.create(ai.getBaseUrl(), Math.min(ai.getConnectTimeoutMs(), ai.getHealthTimeoutMs()), ai.getHealthTimeoutMs());
    }

    private <T> T call(Supplier<T> s, ErrorCode notFound) {
        try {
            T v = s.get();
            if (v == null) {
                throw new BizException(ErrorCode.AI_INFERENCE_FAILED, "Python AI returned an empty body");
            }
            return v;
        } catch (Exception e) {
            throw HttpClients.translate(e, "Python AI", ErrorCode.AI_SERVICE_UNAVAILABLE, ErrorCode.AI_INFERENCE_FAILED, notFound);
        }
    }

    @Override
    public AiHealth health() {
        return call(() -> healthClient.get().uri("/health").retrieve().body(AiHealth.class), null);
    }

    @Override
    public PredictResponse predict(PredictRequest request) {
        return call(() -> client.post().uri("/predict").contentType(MediaType.APPLICATION_JSON).body(request)
                .retrieve().body(PredictResponse.class), ErrorCode.MODEL_NOT_FOUND);
    }

    @Override
    public List<PredictResponse> predictBatch(List<PredictRequest> windows) {
        BatchPredictResponse resp = call(() -> longClient.post().uri("/predict/batch").contentType(MediaType.APPLICATION_JSON)
                .body(new BatchPredictRequest(windows)).retrieve().body(BatchPredictResponse.class), ErrorCode.MODEL_NOT_FOUND);
        return resp.getResults() == null ? List.of() : resp.getResults();
    }

    @Override
    public Map<String, Object> preprocess(Map<String, Object> request) {
        return call(() -> client.post().uri("/preprocess").contentType(MediaType.APPLICATION_JSON).body(request).retrieve().body(MAP), null);
    }

    @Override
    public Map<String, Object> features(Map<String, Object> request) {
        return call(() -> client.post().uri("/features").contentType(MediaType.APPLICATION_JSON).body(request).retrieve().body(MAP), null);
    }

    @Override
    public List<AiModelInfo> listModels() {
        return call(() -> client.get().uri("/models").retrieve().body(new ParameterizedTypeReference<List<AiModelInfo>>() {
        }), null);
    }

    @Override
    public Map<String, Object> currentModel() {
        return call(() -> client.get().uri("/models/current").retrieve().body(MAP), ErrorCode.AI_MODEL_NOT_LOADED);
    }

    @Override
    public Map<String, Object> model(String version) {
        return call(() -> client.get().uri("/models/{v}", version).retrieve().body(MAP), ErrorCode.MODEL_NOT_FOUND);
    }

    @Override
    public Map<String, Object> loadModel(String version, String modelPath) {
        Map<String, Object> body = new HashMap<>();
        body.put("version", version);
        if (modelPath != null && !modelPath.isBlank()) {
            body.put("modelPath", modelPath);
        }
        return call(() -> longClient.post().uri("/models/load").contentType(MediaType.APPLICATION_JSON).body(body)
                .retrieve().body(MAP), ErrorCode.MODEL_NOT_FOUND);
    }

    @Override
    public Map<String, Object> evaluate(EvaluateRequest request) {
        return call(() -> longClient.post().uri("/evaluate").contentType(MediaType.APPLICATION_JSON).body(request)
                .retrieve().body(MAP), ErrorCode.MODEL_NOT_FOUND);
    }

    @Override
    public Map<String, Object> ablation(String version) {
        return call(() -> longClient.get().uri("/models/{v}/ablation", version).retrieve().body(MAP), ErrorCode.MODEL_NOT_FOUND);
    }

    @Override
    public List<AiDatasetInfo> datasets() {
        return call(() -> client.get().uri("/datasets").retrieve().body(new ParameterizedTypeReference<List<AiDatasetInfo>>() {
        }), null);
    }

    @Override
    public SimulateResponse simulate(SimulateRequest request) {
        return call(() -> client.post().uri("/simulate").contentType(MediaType.APPLICATION_JSON).body(request)
                .retrieve().body(SimulateResponse.class), null);
    }
}
