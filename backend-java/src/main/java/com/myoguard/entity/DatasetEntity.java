package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("dataset_meta")
public class DatasetEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private String datasetVersion;
    private String name;
    private String path;
    private Integer windows;
    private String labelDistributionJson;
    private Integer subjects;
    private String dataSource;
    private String description;
    private String source;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
