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
public class InterventionVO {
    private Long interventionId;
    private Long sessionId;
    private Long riskEventId;
    private String type;
    private String title;
    private String content;
    private Integer durationMinutes;
    private String status;
    private String source;
    private Double createdElapsedSecond;
    private Double startedElapsedSecond;
    private Double completedElapsedSecond;
    private LocalDateTime startedAt;
    private LocalDateTime completedAt;
    private LocalDateTime createdAt;
}
