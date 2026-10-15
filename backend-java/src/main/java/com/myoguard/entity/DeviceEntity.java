package com.myoguard.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("device")
public class DeviceEntity {
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;
    private String deviceCode;
    private String name;
    private String deviceType;
    private String firmwareVersion;
    private Integer channelCount;
    private Integer defaultSamplingRate;
    private String secretHash;
    private Long boundUserId;
    private String status;
    private Integer battery;
    private LocalDateTime lastSeen;
    private Long createdBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
