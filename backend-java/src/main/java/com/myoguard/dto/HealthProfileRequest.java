package com.myoguard.dto;

import jakarta.validation.constraints.*;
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
public class HealthProfileRequest {
    private @Min(0) @Max(1440) Integer averageSittingMinutes;
    private @Min(0) @Max(50) Integer exerciseFrequencyPerWeek;
    private Boolean lowBackDiscomfort;
    private @Size(max = 500) String remarks;
}
