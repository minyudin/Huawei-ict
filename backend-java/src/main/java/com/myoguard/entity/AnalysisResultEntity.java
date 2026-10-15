package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("analysis_result")
public class AnalysisResultEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long sessionId;
    private Integer windowIndex;
    private String windowId;
    private Long timestampMs;
    private Long windowStartMs;
    private Long windowEndMs;
    private Double elapsedSecond;
    private String label;
    private Double fatigueProbability;
    private Double confidence;
    private String modelVersion;
    private Double rms;
    private Double mav;
    private Double wl;
    private Double zc;
    private Double mdf;
    private Double mnf;
    private Double peakCount;
    private Double multiPeakRatio;
    private Double psa5to10;
    private Double rmsLeft;
    private Double rmsRight;
    private Double mdfLeft;
    private Double mdfRight;
    private Double symmetryIndex;
    private Double correlation;
    private Double sqi;
    private Boolean lowConfidence;
    private Double riskScore;
    private String riskLevel;
    private String riskFactorsJson;
    private String stage;
    private Double latencyMs;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
