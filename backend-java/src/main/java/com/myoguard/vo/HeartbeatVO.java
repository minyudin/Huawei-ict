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
public class HeartbeatVO {
    private long serverTime;
    private String status;
    /** running session this device is assigned to, so firmware knows where to upload chunks */
    private Long currentSessionId;
}
