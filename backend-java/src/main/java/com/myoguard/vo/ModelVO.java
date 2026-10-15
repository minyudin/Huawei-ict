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
public class ModelVO {
    private Long modelId;
    private String version;
    private String name;
    private String framework;
    private String architecture;
    private String task;
    private String modelPath;
    private String datasetVersion;
    private String dataSource;
    private Map<String, Object> metrics;
    private String trainedAt;
    private boolean production;
    private String status;
    private String source;
    private String evaluationStatus;
    private LocalDateTime evaluatedAt;
    private LocalDateTime productionSince;
    private Long previousModelId;
    private LocalDateTime createdAt;
    private Map<String, Object> runtimeInfo;
}
