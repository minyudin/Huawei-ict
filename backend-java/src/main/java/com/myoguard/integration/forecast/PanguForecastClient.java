package com.myoguard.integration.forecast;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.http.HttpClients;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Client of a deployed Pangu-Predict-Reg-TS service (ModelArts Studio, "时序预测回归微调产物推理"):
 * POST {url}/ with body {context_len, prediction_len, data:[{context:{column:[...]}}]},
 * response {data:[{prediction:{column:[...]}}]}. Auth: X-Apig-AppCode (API Key) or X-Auth-Token (IAM password
 * token, cached 23 h; the official validity is 24 h).
 */
@Slf4j
@Component
public class PanguForecastClient {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP = new ParameterizedTypeReference<>() {
    };
    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = new com.fasterxml.jackson.databind.ObjectMapper();
    private static final long TOKEN_TTL_MS = 23L * 3600 * 1000;
    private final MyoGuardProperties.Forecast cfg;
    private volatile RestClient client;
    private volatile String iamToken;
    private volatile long iamTokenAt;

    public PanguForecastClient(MyoGuardProperties props) {
        this.cfg = props.getForecast();
    }

    /** URL plus one auth method present. */
    public boolean isConfigured() {
        if (cfg.getUrl() == null || cfg.getUrl().isBlank()) return false;
        if (cfg.getApiKey() != null && !cfg.getApiKey().isBlank()) return true;
        MyoGuardProperties.Iam iam = cfg.getIam();
        return !iam.getDomain().isBlank() && !iam.getUsername().isBlank() && !iam.getPassword().isBlank();
    }

    public String authMode() {
        return cfg.getApiKey() != null && !cfg.getApiKey().isBlank() ? "API_KEY" : "IAM_TOKEN";
    }

    /** Returns the predicted values of {@code target}, one per future step. */
    @SuppressWarnings("unchecked")
    public List<Double> predict(Map<String, List<Double>> context, String target) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("context_len", cfg.getContextLen());
        body.put("prediction_len", cfg.getPredictionLen());
        body.put("data", List.of(Map.of("context", context)));
        try {
            RestClient.RequestBodySpec req = client().post().uri("").contentType(MediaType.APPLICATION_JSON);
            if ("API_KEY".equals(authMode())) {
                req = req.header("X-Apig-AppCode", cfg.getApiKey());
            } else {
                req = req.header("X-Auth-Token", token());
            }
            // Serialized up front so the request carries Content-Length instead of chunked encoding.
            Map<String, Object> resp = req.body(JSON.writeValueAsBytes(body)).retrieve().body(MAP);
            List<Map<String, Object>> data = resp == null ? null : (List<Map<String, Object>>) resp.get("data");
            if (data == null || data.isEmpty()) {
                throw new BizException(ErrorCode.FORECAST_SERVICE_UNAVAILABLE, "Pangu forecast returned no data");
            }
            Map<String, Object> pred = (Map<String, Object>) data.get(0).get("prediction");
            Object series = pred == null ? null : pred.get(target);
            if (!(series instanceof List<?> list)) {
                throw new BizException(ErrorCode.FORECAST_SERVICE_UNAVAILABLE, "Pangu forecast has no '" + target + "' prediction");
            }
            List<Double> out = new ArrayList<>(list.size());
            for (Object o : list) out.add(o instanceof Number n ? n.doubleValue() : null);
            return out;
        } catch (Exception e) {
            if (e instanceof org.springframework.web.client.RestClientResponseException re && re.getStatusCode().value() == 401) {
                iamToken = null;
            }
            throw HttpClients.translate(e, "Pangu forecast", ErrorCode.FORECAST_SERVICE_UNAVAILABLE,
                    ErrorCode.FORECAST_SERVICE_UNAVAILABLE, ErrorCode.FORECAST_SERVICE_UNAVAILABLE);
        }
    }

    private RestClient client() {
        if (client == null) {
            String url = cfg.getUrl().endsWith("/") ? cfg.getUrl() : cfg.getUrl() + "/";
            client = HttpClients.create(url, cfg.getConnectTimeoutMs(), cfg.getReadTimeoutMs());
        }
        return client;
    }

    /** IAM password-auth token (POST /v3/auth/tokens, token in the X-Subject-Token response header). */
    private synchronized String token() {
        if (iamToken != null && System.currentTimeMillis() - iamTokenAt < TOKEN_TTL_MS) {
            return iamToken;
        }
        MyoGuardProperties.Iam iam = cfg.getIam();
        Map<String, Object> user = Map.of("name", iam.getUsername(), "password", iam.getPassword(),
                "domain", Map.of("name", iam.getDomain()));
        Map<String, Object> body = Map.of("auth", Map.of(
                "identity", Map.of("methods", List.of("password"), "password", Map.of("user", user)),
                "scope", Map.of("project", Map.of("name", iam.getProject()))));
        ResponseEntity<Void> resp = HttpClients.create(iam.getEndpoint(), cfg.getConnectTimeoutMs(), cfg.getReadTimeoutMs())
                .post().uri("/v3/auth/tokens").contentType(MediaType.APPLICATION_JSON).body(writeJson(body)).retrieve().toBodilessEntity();
        String t = resp.getHeaders().getFirst("X-Subject-Token");
        if (t == null || t.isBlank()) {
            throw new BizException(ErrorCode.FORECAST_SERVICE_UNAVAILABLE, "IAM returned no X-Subject-Token");
        }
        iamToken = t;
        iamTokenAt = System.currentTimeMillis();
        log.info("Pangu forecast: IAM token refreshed for project {}", iam.getProject());
        return t;
    }

    private static byte[] writeJson(Object body) {
        try {
            return JSON.writeValueAsBytes(body);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
