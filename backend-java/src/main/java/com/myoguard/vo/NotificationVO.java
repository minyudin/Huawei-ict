package com.myoguard.vo;

import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Builder
public class NotificationVO {
    private String notificationId;
    private String type;
    private String level;
    private String title;
    private String message;
    private String sessionId;
    private boolean read;
    private int repeatCount;
    private LocalDateTime updatedAt;
    private LocalDateTime createdAt;
}
