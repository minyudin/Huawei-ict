package com.myoguard.infrastructure.redis;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;

@Slf4j
@Service
@RequiredArgsConstructor
public class TokenBlacklistService {
    private final StringRedisTemplate redis;

    public void blacklist(String jti, long expiresAtMs) {
        long ttl = expiresAtMs - System.currentTimeMillis();
        if (jti == null || ttl <= 0) {
            return;
        }
        try {
            redis.opsForValue().set(RedisKeys.tokenBlacklist(jti), "1", Duration.ofMillis(ttl));
        } catch (Exception e) {
            log.warn("Redis unavailable, token blacklist skipped: {}", e.getMessage());
        }
    }

    public boolean isBlacklisted(String jti) {
        if (jti == null) {
            return false;
        }
        try {
            return Boolean.TRUE.equals(redis.hasKey(RedisKeys.tokenBlacklist(jti)));
        } catch (Exception e) {
            return false;
        }
    }
}
