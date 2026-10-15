package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("signal_quality_record")
public class SignalQualityEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long sessionId;
    private Long analysisId;
    private Integer windowIndex;
    private Long timestampMs;
    private Double elapsedSecond;
    private Double sqi;
    private String level;
    private String contact;
    private Double powerlineNoise;
    private Double baselineDrift;
    private Boolean saturation;
    private Boolean motionArtifact;
    private String messagesJson;
    private String perChannelJson;
    private Boolean lowConfidence;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
