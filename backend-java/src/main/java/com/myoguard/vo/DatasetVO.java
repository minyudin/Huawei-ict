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
public class DatasetVO {
    private Long datasetId;
    private String datasetVersion;
    private String name;
    private String path;
    private Integer windows;
    private Map<String, Object> labelDistribution;
    private Integer subjects;
    private String dataSource;
    private String description;
    private String source;
    private LocalDateTime createdAt;
}
