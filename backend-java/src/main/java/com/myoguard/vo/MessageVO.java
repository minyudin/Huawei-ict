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
public class MessageVO {
    private Long messageId;
    private String role;
    private String content;
    private List<Map<String, Object>> sources;
    private String generatedBy;
    private LocalDateTime createdAt;
}
