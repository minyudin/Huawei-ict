package com.myoguard.vo;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ChatVO {
    private Long conversationId;
    private String answer;
    private List<Map<String, Object>> sources;
    private String generatedBy;
    private String disclaimer;
    /** Health tools the agent called for this answer: name, title, summary (the data the answer is based on). */
    private List<Map<String, Object>> toolCalls;
}
