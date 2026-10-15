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
public class ModelRegisterRequest {
    private @NotBlank String name;
    private @NotBlank String version;
    private String framework;
    private String architecture;
    private String task;
    private String modelPath;
    private String datasetVersion;
    private String dataSource;
    private Map<String, Object> metrics;
}
