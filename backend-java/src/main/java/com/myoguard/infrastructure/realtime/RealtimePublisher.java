package com.myoguard.infrastructure.realtime;

/**
 * Realtime push abstraction used by business code. The default implementation is a plain WebSocket
 * fan-out per session; SSE/MQTT can be plugged in without touching callers.
 * Message types follow contract section 22.
 */
public interface RealtimePublisher {
    String EMG_FRAME = "EMG_FRAME";
    String AI_RESULT = "AI_RESULT";
    String FEATURE_UPDATE = "FEATURE_UPDATE";
    String RISK_UPDATE = "RISK_UPDATE";
    String SIGNAL_QUALITY = "SIGNAL_QUALITY";
    String ALERT = "ALERT";
    String SESSION_STATUS = "SESSION_STATUS";
    String REPLAY_FRAME = "REPLAY_FRAME";

    void publish(String type, Long sessionId, long timestamp, Object data);

    boolean hasSubscribers(Long sessionId);

    default void publishEmgFrame(Long sessionId, long ts, Object data) {
        publish(EMG_FRAME, sessionId, ts, data);
    }

    default void publishAnalysisResult(Long sessionId, long ts, Object aiResult, Object features) {
        publish(AI_RESULT, sessionId, ts, aiResult);
        publish(FEATURE_UPDATE, sessionId, ts, features);
    }

    default void publishRiskUpdate(Long sessionId, long ts, Object data) {
        publish(RISK_UPDATE, sessionId, ts, data);
    }

    default void publishSignalQuality(Long sessionId, long ts, Object data) {
        publish(SIGNAL_QUALITY, sessionId, ts, data);
    }

    default void publishRiskEvent(Long sessionId, long ts, Object alert) {
        publish(ALERT, sessionId, ts, alert);
    }

    default void publishSessionStatus(Long sessionId, Object data) {
        publish(SESSION_STATUS, sessionId, System.currentTimeMillis(), data);
    }

    default void publishReplayFrame(Long sessionId, Object data) {
        publish(REPLAY_FRAME, sessionId, System.currentTimeMillis(), data);
    }
}
