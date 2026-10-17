package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/** In-app notification (inbox). {@code readAt == null} means unread. */
@Data
@TableName("notification")
public class NotificationEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long userId;
    private String type;
    private String level;
    private String title;
    private String message;
    private Long sessionId;
    private LocalDateTime readAt;
    /** RISK notifications of one session are merged while unread: count of alerts folded into this row */
    private Integer repeatCount;
    private LocalDateTime updatedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
