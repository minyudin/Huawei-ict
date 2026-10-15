package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("subject")
public class SubjectEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private String subjectCode;
    private String gender;
    private Integer age;
    private Double heightCm;
    private Double weightKg;
    private String groupName;
    private Long experimentId;
    private String remarks;
    private Long createdBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
