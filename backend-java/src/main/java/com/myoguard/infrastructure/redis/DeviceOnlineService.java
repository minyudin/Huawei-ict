package com.myoguard.infrastructure.redis;

import com.myoguard.config.MyoGuardProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

/**
 * Device online status. A device is ONLINE while its status key exists (TTL refreshed by heartbeat
 * or by incoming data); an expired key means OFFLINE.
 */
@Service
@RequiredArgsConstructor
public class DeviceOnlineService {
    private final RedisJsonStore store;
    private final MyoGuardProperties props;

    public record DeviceLiveStatus(boolean online, Integer battery, Integer signal, String firmwareVersion,
                                   Long lastSeenMs, Long currentSessionId, String transport) {
    }

    private Duration ttl() {
        return Duration.ofSeconds(props.getRealtime().getDeviceOnlineTtlSeconds());
    }

    public void heartbeat(Long deviceId, Integer battery, Integer signal, String firmwareVersion) {
        Map<String, Object> cur = store.getMap(RedisKeys.deviceStatus(deviceId));
        Map<String, Object> m = cur == null ? new HashMap<>() : new HashMap<>(cur);
        if (battery != null) m.put("battery", battery);
        if (signal != null) m.put("signal", signal);
        if (firmwareVersion != null) m.put("firmwareVersion", firmwareVersion);
        m.put("lastSeen", System.currentTimeMillis());
        store.put(RedisKeys.deviceStatus(deviceId), m, ttl());
    }

    /** Data arrived from the device for a session: keeps the device online and records the session. */
    public void touch(Long deviceId, Long sessionId) {
        Map<String, Object> cur = store.getMap(RedisKeys.deviceStatus(deviceId));
        Map<String, Object> m = cur == null ? new HashMap<>() : new HashMap<>(cur);
        m.put("lastSeen", System.currentTimeMillis());
        if (sessionId != null) m.put("currentSessionId", String.valueOf(sessionId));
        store.put(RedisKeys.deviceStatus(deviceId), m, ttl());
    }

    public void clearSession(Long deviceId) {
        Map<String, Object> cur = store.getMap(RedisKeys.deviceStatus(deviceId));
        if (cur != null) {
            Map<String, Object> m = new HashMap<>(cur);
            m.remove("currentSessionId");
            store.put(RedisKeys.deviceStatus(deviceId), m, ttl());
        }
    }

    /** Records how the device last reached us: HTTP (direct) or IOTDA (rule-engine push). */
    public void markTransport(Long deviceId, String transport) {
        Map<String, Object> cur = store.getMap(RedisKeys.deviceStatus(deviceId));
        if (cur != null && !transport.equals(cur.get("transport"))) {
            Map<String, Object> m = new HashMap<>(cur);
            m.put("transport", transport);
            store.put(RedisKeys.deviceStatus(deviceId), m, ttl());
        }
    }

    /** Platform reported the device offline (IoTDA device.status): drop the live state immediately. */
    public void offline(Long deviceId) {
        store.delete(RedisKeys.deviceStatus(deviceId));
    }

    public DeviceLiveStatus get(Long deviceId) {
        Map<String, Object> m = store.getMap(RedisKeys.deviceStatus(deviceId));
        if (m == null) {
            return new DeviceLiveStatus(false, null, null, null, null, null, null);
        }
        Object sid = m.get("currentSessionId");
        return new DeviceLiveStatus(true, asInt(m.get("battery")), asInt(m.get("signal")),
                (String) m.get("firmwareVersion"), asLong(m.get("lastSeen")),
                sid == null ? null : Long.valueOf(sid.toString()), (String) m.get("transport"));
    }

    private static Integer asInt(Object o) {
        return o instanceof Number n ? n.intValue() : null;
    }

    private static Long asLong(Object o) {
        return o instanceof Number n ? n.longValue() : null;
    }
}
