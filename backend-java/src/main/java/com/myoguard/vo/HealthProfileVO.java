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
public class HealthProfileVO {
    private Long userId;
    private Integer averageSittingMinutes;
    private Integer exerciseFrequencyPerWeek;
    private Boolean lowBackDiscomfort;
    private String remarks;
    private LocalDateTime updatedAt;
}
