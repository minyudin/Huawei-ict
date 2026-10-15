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
public class EmgSegmentVO {
    private long startMs;
    private long durationMs;
    private Double samplingRate;
    private int downsample;
    private Map<String, float[]> channels;
}
