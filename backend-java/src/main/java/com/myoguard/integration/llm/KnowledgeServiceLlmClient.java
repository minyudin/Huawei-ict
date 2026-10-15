package com.myoguard.integration.llm;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.http.HttpClients;
import com.myoguard.integration.knowledge.dto.LlmReport;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Component
public class KnowledgeServiceLlmClient implements LlmClient {
    private final RestClient client;

    public KnowledgeServiceLlmClient(MyoGuardProperties props) {
        MyoGuardProperties.Knowledge k = props.getKnowledge();
        this.client = HttpClients.create(k.getBaseUrl(), k.getConnectTimeoutMs(), k.getReadTimeoutMs());
    }

    @Override
    public LlmReport generateReport(Map<String, Object> sessionReport) {
        try {
            LlmReport r = client.post().uri("/llm/report").contentType(MediaType.APPLICATION_JSON).body(sessionReport)
                    .retrieve().body(LlmReport.class);
            if (r == null || r.getText() == null || r.getText().isBlank()) {
                throw new BizException(ErrorCode.LLM_SERVICE_UNAVAILABLE, "empty LLM report");
            }
            return r;
        } catch (Exception e) {
            throw HttpClients.translate(e, "knowledge-service LLM", ErrorCode.LLM_SERVICE_UNAVAILABLE,
                    ErrorCode.LLM_SERVICE_UNAVAILABLE, null);
        }
    }
}
