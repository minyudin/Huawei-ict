package com.myoguard.infrastructure.redis;

import com.myoguard.config.MyoGuardProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;

/** Session lifecycle state and replay state cached in Redis. */
@Service
@RequiredArgsConstructor
public class SessionCacheService {
    private final RedisJsonStore store;
    private final MyoGuardProperties props;

    public void saveState(Long sessionId, Map<String, Object> state) {
        store.put(RedisKeys.sessionState(sessionId), state, Duration.ofHours(props.getRealtime().getRedisStateTtlHours()));
    }

    public Map<String, Object> getState(Long sessionId) {
        return store.getMap(RedisKeys.sessionState(sessionId));
    }

    public void saveReplayState(Long replayId, Map<String, Object> state) {
        store.put(RedisKeys.replayState(replayId), state, Duration.ofHours(6));
    }

    public Map<String, Object> getReplayState(Long replayId) {
        return store.getMap(RedisKeys.replayState(replayId));
    }
}
