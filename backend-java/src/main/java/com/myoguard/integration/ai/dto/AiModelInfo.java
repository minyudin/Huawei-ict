package com.myoguard.integration.ai.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class AiModelInfo {
    private String version;
    private String name;
    private String framework;
    private String architecture;
    private String task;
    private String modelPath;
    private String datasetVersion;
    private String dataSource;
    private Map<String, Object> metrics;
    private Object trainedAt;
    private Boolean production;
}
