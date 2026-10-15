package com.myoguard.infrastructure.redis;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Low-level JSON value store on Redis. Uses its own ObjectMapper (numbers stay numbers) and never
 * propagates Redis failures: realtime processing must keep running when Redis has a hiccup.
 */
@Slf4j
@Component
class RedisJsonStore {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };
    private final StringRedisTemplate redis;
    private final ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule())
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
    private final AtomicLong lastWarn = new AtomicLong();

    RedisJsonStore(StringRedisTemplate redis) {
        this.redis = redis;
    }

    void put(String key, Object value, Duration ttl) {
        try {
            String json = mapper.writeValueAsString(value);
            if (ttl == null) {
                redis.opsForValue().set(key, json);
            } else {
                redis.opsForValue().set(key, json, ttl);
            }
        } catch (Exception e) {
            warn("put " + key, e);
        }
    }

    Map<String, Object> getMap(String key) {
        try {
            String json = redis.opsForValue().get(key);
            return json == null ? null : mapper.readValue(json, MAP);
        } catch (Exception e) {
            warn("get " + key, e);
            return null;
        }
    }

    void delete(String key) {
        try {
            redis.delete(key);
        } catch (Exception e) {
            warn("delete " + key, e);
        }
    }

    boolean ping() {
        try {
            String pong = redis.execute((org.springframework.data.redis.core.RedisCallback<String>) c -> c.ping());
            return "PONG".equalsIgnoreCase(pong);
        } catch (Exception e) {
            return false;
        }
    }

    private void warn(String op, Exception e) {
        long now = System.currentTimeMillis();
        long prev = lastWarn.get();
        if (now - prev > 10_000 && lastWarn.compareAndSet(prev, now)) {
            log.warn("Redis operation failed ({}): {}", op, e.getMessage());
        }
    }
}
