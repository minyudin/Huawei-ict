package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/** Who looked at / changed something that is not theirs through a role (admin, researcher). */
@Data
@TableName("audit_log")
public class AuditLogEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long actorId;
    private String actorName;
    private String actorRole;
    private String action;
    private String targetType;
    private Long targetId;
    private Long targetUserId;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
