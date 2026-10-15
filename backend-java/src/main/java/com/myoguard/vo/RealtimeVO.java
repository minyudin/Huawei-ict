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
public class RealtimeVO {
    private Long sessionId;
    private String status;
    private Double elapsedSeconds;
    private Double fatigueProbability;
    private String fatigueLabel;
    private Double riskScore;
    private String riskLevel;
    private Double signalQuality;
    private String stage;
    private Map<String, Object> features;
    private Double timeScale;
    private Boolean simulationRunning;
    private String simulationProfile;
    private Boolean aiAvailable;
    private String aiMessage;
    private long sampleCount;
    private long lastUpdate;
}
