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
public class InterventionRequest {
    private @NotBlank String type;
    private @NotBlank String title;
    private String content;
    private @Min(1) @Max(240) Integer durationMinutes;
}
