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
public class InterventionComparisonVO {
    private Long interventionId;
    private Map<String, Object> before;
    private Map<String, Object> after;
    private Map<String, Object> improvement;
    private int beforeWindows;
    private int afterWindows;
    private String afterSource;
}
