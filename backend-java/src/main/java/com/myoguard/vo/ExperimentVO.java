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
public class ExperimentVO {
    private Long experimentId;
    private String name;
    private String protocol;
    private String description;
    private String datasetVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private List<SubjectVO> subjects;
    private List<SessionVO> sessions;
    private List<ModelVO> models;
    private List<Map<String, Object>> evaluations;
}
