package com.myoguard.dto;

import jakarta.validation.constraints.*;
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
public class CreateSessionRequest {
    private Long userId;
    private Long subjectId;
    private Long deviceId;
    private Long experimentId;
    private String protocol;
    private Integer samplingRate;
    private List<String> channels;
    private String sourceType;
    private @Size(max = 500) String remarks;
    /** virtual seconds; the session finishes automatically once reached (null = until stopped) */
    private Integer plannedDurationSeconds;
}
