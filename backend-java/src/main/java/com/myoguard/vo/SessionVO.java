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
public class SessionVO {
    private Long sessionId;
    private Long userId;
    private Long subjectId;
    private Long deviceId;
    private Long experimentId;
    private String protocol;
    private Integer samplingRate;
    private List<String> channels;
    private String sourceType;
    private String status;
    private String remarks;
    private Double durationSeconds;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Double latestRiskScore;
    private String latestRiskLevel;
    private Double latestFatigueProbability;
    private Double timeScale;
    private Integer plannedDurationSeconds;
    private long sampleCount;
    private String storageType;
    private String analysisStatus;
    private Boolean simulationRunning;
    private String title;
    private Boolean pinned;
    private Boolean archived;
    private LocalDateTime createdAt;
}
