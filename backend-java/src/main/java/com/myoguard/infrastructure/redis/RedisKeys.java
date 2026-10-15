package com.myoguard.infrastructure.redis;

/** The only place where Redis key names are built (see local-dev doc 3.2). */
final class RedisKeys {
    private static final String P = "myoguard:";

    private RedisKeys() {
    }

    static String deviceStatus(Long deviceId) {
        return P + "device:" + deviceId + ":status";
    }

    static String sessionState(Long sessionId) {
        return P + "session:" + sessionId + ":state";
    }

    static String sessionBuffer(Long sessionId, String channel) {
        return P + "session:" + sessionId + ":buffer:" + channel;
    }

    static String latestAi(Long sessionId) {
        return P + "session:" + sessionId + ":latest-ai";
    }

    static String latestRisk(Long sessionId) {
        return P + "session:" + sessionId + ":latest-risk";
    }

    static String latestSqi(Long sessionId) {
        return P + "session:" + sessionId + ":latest-sqi";
    }

    static String replayState(Long replayId) {
        return P + "replay:" + replayId + ":state";
    }

    static String tokenBlacklist(String jti) {
        return P + "auth:blacklist:" + jti;
    }
}
