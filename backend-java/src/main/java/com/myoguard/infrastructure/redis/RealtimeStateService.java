package com.myoguard.infrastructure.redis;

import com.myoguard.config.MyoGuardProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;

/** Latest per-session realtime values: latest window, AI result, risk, signal quality. */
@Service
@RequiredArgsConstructor
public class RealtimeStateService {
    private final RedisJsonStore store;
    private final MyoGuardProperties props;

    private Duration ttl() {
        return Duration.ofHours(props.getRealtime().getRedisStateTtlHours());
    }

    public void saveLatestWindow(Long sessionId, String channel, float[] samples) {
        store.put(RedisKeys.sessionBuffer(sessionId, channel), samples, Duration.ofHours(1));
    }

    public void saveLatestAi(Long sessionId, Map<String, Object> value) {
        store.put(RedisKeys.latestAi(sessionId), value, ttl());
    }

    public Map<String, Object> getLatestAi(Long sessionId) {
        return store.getMap(RedisKeys.latestAi(sessionId));
    }

    public void saveLatestRisk(Long sessionId, Map<String, Object> value) {
        store.put(RedisKeys.latestRisk(sessionId), value, ttl());
    }

    public Map<String, Object> getLatestRisk(Long sessionId) {
        return store.getMap(RedisKeys.latestRisk(sessionId));
    }

    public void saveLatestSqi(Long sessionId, Map<String, Object> value) {
        store.put(RedisKeys.latestSqi(sessionId), value, ttl());
    }

    public Map<String, Object> getLatestSqi(Long sessionId) {
        return store.getMap(RedisKeys.latestSqi(sessionId));
    }

    public void clearSession(Long sessionId, Iterable<String> channels) {
        for (String ch : channels) {
            store.delete(RedisKeys.sessionBuffer(sessionId, ch));
        }
    }

    public boolean ping() {
        return store.ping();
    }
}
