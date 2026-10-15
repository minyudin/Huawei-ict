package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("session_report")
public class SessionReportEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long sessionId;
    private String reportType;
    private String content;
    private String generatedBy;
    private Long createdBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
