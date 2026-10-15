package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("personal_baseline")
public class BaselineEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private Long userId;
    private Integer version;
    private String strategy;
    private String sessionIds;
    private Double rms;
    private Double mdf;
    private Double multiPeakRatio;
    private Double symmetryIndex;
    private Double fatigueProbability;
    private Integer windowCount;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
