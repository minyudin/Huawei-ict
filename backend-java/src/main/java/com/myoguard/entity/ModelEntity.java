package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("model_registry")
public class ModelEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private String version;
    private String name;
    private String framework;
    private String architecture;
    private String task;
    private String modelPath;
    private String datasetVersion;
    private String dataSource;
    private String metricsJson;
    private String trainedAt;
    private Boolean production;
    private Long previousModelId;
    private LocalDateTime productionSince;
    private String status;
    private String source;
    private String evaluationStatus;
    private String evaluationJson;
    private String evaluationError;
    private LocalDateTime evaluatedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
