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
public class EmgMetadataVO {
    private Integer samplingRate;
    private List<String> channels;
    private long sampleCount;
    private Double durationSeconds;
    private Double virtualDurationSeconds;
    private String storageType;
    private String storageKey;
    private List<Map<String, Object>> files;
}
