package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("emg_session")
public class SessionEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long userId;
    private Long subjectId;
    private Long deviceId;
    private Long experimentId;
    private String protocol;
    private Integer samplingRate;
    private String channels;
    private String sourceType;
    private String remarks;
    private String status;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Double durationSeconds;
    private Double timeScale;
    private Integer plannedDurationSeconds;
    private Long sampleCount;
    private Double latestRiskScore;
    private String latestRiskLevel;
    private Double latestFatigueProbability;
    private String storageType;
    private String storageKey;
    private String analysisStatus;
    private String summaryJson;
    private String title;
    private Boolean pinned;
    private Boolean archived;
    @TableLogic
    private Integer deleted;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
