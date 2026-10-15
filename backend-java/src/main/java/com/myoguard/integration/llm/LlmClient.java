package com.myoguard.integration.llm;

import com.myoguard.integration.knowledge.dto.LlmReport;

import java.util.Map;

/** Natural-language report generation (knowledge-service /llm/report). Throws BizException 8002 on failure. */
public interface LlmClient {
    LlmReport generateReport(Map<String, Object> sessionReport);
}
