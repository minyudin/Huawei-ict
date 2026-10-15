package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("knowledge_message")
public class MessageEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long conversationId;
    private String role;
    private String content;
    private String sourcesJson;
    private String generatedBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
