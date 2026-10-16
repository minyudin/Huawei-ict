package com.myoguard.vo;

import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Builder
public class AuditLogVO {
    private String auditId;
    private String actorId;
    private String actorName;
    private String actorRole;
    private String action;
    private String targetType;
    private String targetId;
    private String targetUserId;
    private LocalDateTime createdAt;
}
