package com.myoguard.integration.knowledge;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.http.HttpClients;
import com.myoguard.integration.knowledge.dto.ChatTurn;
import com.myoguard.integration.knowledge.dto.KnowledgeChatRequest;
import com.myoguard.integration.knowledge.dto.KnowledgeChatResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

/**
 * Alternative provider: MaxKB application API (open chat + chat_message, API key auth).
 * Document management is done inside MaxKB itself, so the document operations are not supported.
 */
@Component
@ConditionalOnProperty(name = "myoguard.knowledge.provider", havingValue = "maxkb")
public class MaxKbKnowledgeClient implements KnowledgeClient {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP = new ParameterizedTypeReference<>() {
    };
    private final RestClient client;
    private final String apiKey;

    public MaxKbKnowledgeClient(MyoGuardProperties props) {
        MyoGuardProperties.Knowledge k = props.getKnowledge();
        this.client = HttpClients.create(k.getMaxkb().getBaseUrl(), k.getConnectTimeoutMs(), k.getReadTimeoutMs());
        this.apiKey = k.getMaxkb().getApiKey();
    }

    @Override
    public String provider() {
        return "maxkb";
    }

    @Override
    public boolean isUp() {
        try {
            Map<String, Object> m = client.get().uri("/application/profile").header("AUTHORIZATION", apiKey).retrieve().body(MAP);
            return m != null;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public KnowledgeChatResponse chat(KnowledgeChatRequest request) {
        try {
            Map<String, Object> profile = client.get().uri("/application/profile").header("AUTHORIZATION", apiKey).retrieve().body(MAP);
            Object appId = ((Map<String, Object>) profile.get("data")).get("id");
            Map<String, Object> open = client.get().uri("/application/{id}/chat/open", appId).header("AUTHORIZATION", apiKey).retrieve().body(MAP);
            Object chatId = open.get("data");
            StringBuilder msg = new StringBuilder();
            if (request.getContext() != null && !request.getContext().isBlank()) {
                msg.append("【当前监测上下文】").append(request.getContext()).append("\n");
            }
            if (request.getHistory() != null) {
                for (ChatTurn t : request.getHistory()) {
                    msg.append(t.getRole()).append(": ").append(t.getContent()).append("\n");
                }
            }
            msg.append(request.getQuestion());
            Map<String, Object> resp = client.post().uri("/application/chat_message/{chatId}", chatId)
                    .header("AUTHORIZATION", apiKey).contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("message", msg.toString(), "re_chat", false, "stream", false))
                    .retrieve().body(MAP);
            Map<String, Object> data = (Map<String, Object>) resp.get("data");
            String answer = data == null ? null : String.valueOf(data.get("content"));
            return KnowledgeChatResponse.builder().answer(answer).sources(List.of()).generatedBy("MAXKB").build();
        } catch (Exception e) {
            throw HttpClients.translate(e, "MaxKB", ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE,
                    ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, ErrorCode.RESOURCE_NOT_FOUND);
        }
    }

    @Override
    public List<Map<String, Object>> listDocuments() {
        throw new BizException(ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, "document management is handled in the MaxKB console");
    }

    @Override
    public Map<String, Object> createDocument(String title, String content) {
        throw new BizException(ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, "document management is handled in the MaxKB console");
    }

    @Override
    public void deleteDocument(String documentId) {
        throw new BizException(ErrorCode.KNOWLEDGE_SERVICE_UNAVAILABLE, "document management is handled in the MaxKB console");
    }
}
