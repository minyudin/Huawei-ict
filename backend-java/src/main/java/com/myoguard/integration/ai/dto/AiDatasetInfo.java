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
public class AiDatasetInfo {
    private String datasetVersion;
    private String path;
    private Integer windows;
    private Map<String, Object> labelDistribution;
    private Integer subjects;
    private String dataSource;
}
