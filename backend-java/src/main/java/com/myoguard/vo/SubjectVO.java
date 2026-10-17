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
public class SubjectVO {
    private Long subjectId;
    private String subjectCode;
    private String gender;
    private Integer age;
    private Double heightCm;
    private Double weightKg;
    private String groupName;
    private Long experimentId;
    private String remarks;
    private LocalDateTime createdAt;
    private Integer sessionCount;
    private Long windowCount;
    private Double totalDurationSeconds;
    private Long lastSessionId;
    private LocalDateTime lastSessionAt;
    private Double meanRiskScore;
    private Double highRiskRatio;
}
