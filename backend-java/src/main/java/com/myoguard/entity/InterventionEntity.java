package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("intervention")
public class InterventionEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long sessionId;
    private Long userId;
    private Long riskEventId;
    private String type;
    private String title;
    private String content;
    private Integer durationMinutes;
    private String status;
    private String source;
    private Double createdElapsedSecond;
    private Double startedElapsedSecond;
    private Double completedElapsedSecond;
    private LocalDateTime startedAt;
    private LocalDateTime completedAt;
    private Long createdBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
