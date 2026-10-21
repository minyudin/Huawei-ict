package com.myoguard.integration.knowledge;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.http.HttpClients;
import com.myoguard.integration.knowledge.dto.KnowledgeChatRequest;
import com.myoguard.integration.knowledge.dto.KnowledgeChatResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/** Default provider: the project's own knowledge-service (contract 24.1). */
@Component
@ConditionalOnProperty(name = "myoguard.knowledge.provider", havingValue = "local", matchIfMissing = true)
public class LocalKnowledgeClient implements KnowledgeClient {
    private final RestClient client;
    private final RestClient healthClient;

    public LocalKnowledgeClient(MyoGuardProperties props) {
        MyoGuardProperties.Knowledge k = props.getKnowledge();
        this.client = HttpClients.create(k.getBaseUrl(), k.getConnectTimeoutMs(), k.getReadTimeoutMs());
        this.healthClient = HttpClients.create(k.getBaseUrl(), 1500, 2000);
    }

    private <T> T call(Supplier<T> s) {
        try {
            return s.get();
        } catch (Exception e) {
            throw HttpClients.translate(e, "knowledge-service", ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE,
                    ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, ErrorCode.RESOURCE_NOT_FOUND);
        }
    }

    @Override
    public String provider() {
        return "local";
    }

    @Override
    public boolean isUp() {
        try {
            Map<String, Object> m = healthClient.get().uri("/health").retrieve().body(new ParameterizedTypeReference<Map<String, Object>>() {
            });
            return m != null && "UP".equalsIgnoreCase(String.valueOf(m.getOrDefault("status", "UP")));
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public Map<String, Object> details() {
        try {
            Map<String, Object> m = healthClient.get().uri("/health").retrieve().body(new ParameterizedTypeReference<Map<String, Object>>() {
            });
            return m == null ? Map.of() : m;
        } catch (Exception e) {
            return Map.of();
        }
    }

    @Override
    public KnowledgeChatResponse chat(KnowledgeChatRequest request) {
        KnowledgeChatResponse r = call(() -> client.post().uri("/knowledge/chat").contentType(MediaType.APPLICATION_JSON)
                .body(request).retrieve().body(KnowledgeChatResponse.class));
        if (r == null || r.getAnswer() == null) {
            throw new BizException(ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, "knowledge-service returned no answer");
        }
        return r;
    }

    @Override
    public List<Map<String, Object>> listDocuments() {
        Object body = call(() -> client.get().uri("/knowledge/documents").retrieve().body(Object.class));
        return KnowledgeResponses.asList(body);
    }

    @Override
    public Map<String, Object> createDocument(String title, String content) {
        return call(() -> client.post().uri("/knowledge/documents").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("title", title, "content", content))
                .retrieve().body(new ParameterizedTypeReference<Map<String, Object>>() {
                }));
    }

    @Override
    public void deleteDocument(String documentId) {
        call(() -> client.delete().uri("/knowledge/documents/{id}", documentId).retrieve().toBodilessEntity());
    }
}
