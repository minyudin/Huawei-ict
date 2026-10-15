package com.myoguard.application.realtime;

import com.myoguard.infrastructure.redis.SessionCacheService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/** Mirrors the session lifecycle / runtime state into Redis (myoguard:session:{id}:state). */
@Component
@RequiredArgsConstructor
public class SessionStateWriter {
    private final SessionCacheService cache;

    public void write(SessionRuntime rt) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sessionId", String.valueOf(rt.getSessionId()));
        m.put("status", rt.getStatus().name());
        m.put("elapsedSeconds", round1(rt.elapsedSeconds()));
        m.put("timeScale", rt.getClock().scale());
        m.put("simulationRunning", rt.isSimulationRunning());
        m.put("simulationProfile", rt.getSimulationProfile());
        m.put("sampleCount", rt.sampleCount());
        m.put("aiAvailable", rt.isAiAvailable());
        m.put("aiMessage", rt.getLastAiError());
        m.put("updatedAt", System.currentTimeMillis());
        cache.saveState(rt.getSessionId(), m);
    }

    public void writeTerminal(Long sessionId, String status, double elapsedSeconds, long sampleCount) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sessionId", String.valueOf(sessionId));
        m.put("status", status);
        m.put("elapsedSeconds", round1(elapsedSeconds));
        m.put("timeScale", 1.0);
        m.put("simulationRunning", false);
        m.put("sampleCount", sampleCount);
        m.put("updatedAt", System.currentTimeMillis());
        cache.saveState(sessionId, m);
    }

    public Map<String, Object> read(Long sessionId) {
        return cache.getState(sessionId);
    }

    private static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }
}
