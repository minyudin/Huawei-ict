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
public class DeviceStatusVO {
    private Long deviceId;
    private String status;
    private Integer battery;
    private Integer signal;
    private String firmwareVersion;
    private Long currentSessionId;
    private LocalDateTime lastSeen;
    /** HTTP | IOTDA: channel of the last heartbeat/data while online; null when offline. */
    private String transport;
}
