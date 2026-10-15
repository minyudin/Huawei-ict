package com.myoguard.integration.knowledge;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

final class KnowledgeResponses {
    private KnowledgeResponses() {
    }

    /** Accepts either a bare JSON array or an object wrapping it (documents/records/items/data). */
    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> asList(Object body) {
        if (body instanceof List<?> l) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (Object o : l) {
                if (o instanceof Map<?, ?> m) {
                    out.add((Map<String, Object>) m);
                }
            }
            return out;
        }
        if (body instanceof Map<?, ?> m) {
            for (String k : List.of("documents", "records", "items", "data")) {
                if (m.get(k) instanceof List<?>) {
                    return asList(m.get(k));
                }
            }
        }
        return List.of();
    }
}
