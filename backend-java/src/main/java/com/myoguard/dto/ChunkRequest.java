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
public class ChunkRequest {
    private @NotNull Long sessionId;
    private Long deviceId;
    private Integer samplingRate;
    private Long timestamp;
    private Long sequence;
    private @NotNull Map<String, float[]> channels;
}
