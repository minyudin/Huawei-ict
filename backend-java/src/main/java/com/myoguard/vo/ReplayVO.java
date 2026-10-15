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
public class ReplayVO {
    private Long replayId;
    private Long sessionId;
    private Integer speed;
    private String status;
    private Double positionSecond;
    private Double durationSeconds;
}
