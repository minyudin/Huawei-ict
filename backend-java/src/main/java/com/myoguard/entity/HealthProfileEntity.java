package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("user_health_profile")
public class HealthProfileEntity {
    @TableId(type = IdType.INPUT)
    private Long userId;
    private Integer averageSittingMinutes;
    private Integer exerciseFrequencyPerWeek;
    private Boolean lowBackDiscomfort;
    private String remarks;
    private LocalDateTime updatedAt;
}
