package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("risk_event")
public class RiskEventEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long sessionId;
    private Long userId;
    private Long analysisId;
    private Long timestampMs;
    private Double elapsedSecond;
    private Double riskScore;
    private String riskLevel;
    private String code;
    private String title;
    private String message;
    private String factorsJson;
    private Long interventionId;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
