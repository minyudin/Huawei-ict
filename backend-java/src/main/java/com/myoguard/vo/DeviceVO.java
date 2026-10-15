package com.myoguard.vo;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DeviceVO {
    private Long deviceId;
    private String deviceCode;
    private String name;
    private String deviceType;
    private String firmwareVersion;
    private Integer channelCount;
    private Integer defaultSamplingRate;
    private String status;
    private Integer battery;
    private Long boundUserId;
    private Long currentSessionId;
    private LocalDateTime lastSeen;
    private LocalDateTime createdAt;
    private String deviceSecret;
}
