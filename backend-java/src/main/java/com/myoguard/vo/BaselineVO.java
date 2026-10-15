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
public class BaselineVO {
    private Long baselineId;
    private Long userId;
    private Integer version;
    private String strategy;
    private List<String> sessionIds;
    private Integer windowCount;
    private LocalDateTime createdAt;
    private Map<String, Object> metrics;
}
