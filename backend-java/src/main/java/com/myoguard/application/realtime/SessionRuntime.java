package com.myoguard.application.realtime;

import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.risk.RiskModels.BaselineMetrics;
import com.myoguard.domain.risk.RiskModels.RiskAssessment;
import com.myoguard.domain.stage.FatigueStageTracker;
import lombok.Getter;
import lombok.Setter;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/** In-memory state of one active (RUNNING/PAUSED) session, or of an offline import analysis. */
@Getter
@Setter
public class SessionRuntime {
    private final Long sessionId;
    private final Long userId;
    private final Long deviceId;
    private final int samplingRate;
    private final List<String> channels;
    private final String sourceType;
    private final boolean offline;

    private final VirtualClock clock;
    private final MultiChannelRingBuffer buffer;
    private final int windowSize;
    private final int stepSize;
    private long nextWindowEnd;
    private final AtomicInteger windowIndex;
    private Long lastSequence;
    private final AtomicLong droppedWindows = new AtomicLong();
    private final AtomicLong sequenceGaps = new AtomicLong();

    /** Ingest lock: storage append, buffer append and window cutting happen atomically. */
    private final Object ingestLock = new Object();

    /** Pending inference windows (per-session ordering) guarded by itself. */
    private final Deque<WindowJob> pending = new ArrayDeque<>();
    private boolean processing;

    // risk / stage state (only touched by the single drain worker of this session)
    private final FatigueStageTracker stageTracker = new FatigueStageTracker();
    private int consecutiveHigh;
    private Double lastEventVirtualSecond;
    private RiskAssessment lastRisk;
    private volatile BaselineMetrics baseline;
    /** Virtual second at which continuous sitting restarted (after a completed intervention). */
    private volatile double sittingResetSecond;

    private volatile SessionStatus status;
    private volatile boolean simulationRunning;
    private volatile String simulationProfile;
    private volatile boolean aiAvailable = true;
    private volatile String lastAiError;
    private volatile long lastAiErrorLogMs;
    private volatile long lastDeviceTouchMs;
    private volatile long lastStatePersistMs;

    public SessionRuntime(Long sessionId, Long userId, Long deviceId, int samplingRate, List<String> channels,
                          String sourceType, boolean offline, double initialVirtualSeconds, double timeScale,
                          long startAbsoluteSample, int startWindowIndex, double windowSeconds, double stepSeconds) {
        this.sessionId = sessionId;
        this.userId = userId;
        this.deviceId = deviceId;
        this.samplingRate = samplingRate;
        this.channels = List.copyOf(channels);
        this.sourceType = sourceType;
        this.offline = offline;
        this.clock = new VirtualClock(initialVirtualSeconds, timeScale);
        this.windowSize = (int) Math.round(windowSeconds * samplingRate);
        this.stepSize = Math.max(1, (int) Math.round(stepSeconds * samplingRate));
        this.buffer = new MultiChannelRingBuffer(channels, windowSize + 5 * samplingRate, startAbsoluteSample);
        this.nextWindowEnd = startAbsoluteSample + windowSize;
        this.windowIndex = new AtomicInteger(startWindowIndex);
    }

    public double elapsedSeconds() {
        return clock.nowSeconds();
    }

    public double sittingSeconds(double virtualSecond) {
        return Math.max(0, virtualSecond - sittingResetSecond);
    }

    public long sampleCount() {
        return buffer.total();
    }
}
