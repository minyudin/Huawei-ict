package com.myoguard.integration.knowledge;

import com.myoguard.integration.knowledge.dto.KnowledgeChatRequest;
import com.myoguard.integration.knowledge.dto.KnowledgeChatResponse;

import java.util.List;
import java.util.Map;

/**
 * Knowledge assistant engine. Selected by {@code myoguard.knowledge.provider}: local (knowledge-service,
 * default) or maxkb. Failures raise BizException 8001 and must never affect the core pipeline.
 */
public interface KnowledgeClient {
    String provider();

    boolean isUp();

    /** Extra health fields of the engine (e.g. whether the LLM is configured); empty when unknown. */
    default Map<String, Object> details() {
        return Map.of();
    }

    KnowledgeChatResponse chat(KnowledgeChatRequest request);

    List<Map<String, Object>> listDocuments();

    Map<String, Object> createDocument(String title, String content);

    void deleteDocument(String documentId);
}
