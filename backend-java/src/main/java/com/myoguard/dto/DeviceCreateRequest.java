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
public class DeviceCreateRequest {
    private @NotBlank @Size(max = 64) String deviceCode;
    private String name;
    private String deviceType;
    private String firmwareVersion;
    /** FES patch: 12 electrodes (default); 2 for legacy LEFT/RIGHT hardware. */
    private @Min(1) @Max(12) Integer channelCount;
    private @Min(500) @Max(4000) Integer defaultSamplingRate;
}
