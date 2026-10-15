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
public class BaselineComparisonVO {
    private boolean hasBaseline;
    private Integer baselineVersion;
    private Double rmsChangePercent;
    private Double mdfChangePercent;
    private Double multiPeakChangePercent;
    private Double symmetryChangePercent;
    private Map<String, Object> current;
    private Map<String, Object> baseline;
}
