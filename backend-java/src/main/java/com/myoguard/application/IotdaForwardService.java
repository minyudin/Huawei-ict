package com.myoguard.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.JacksonConfig;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.DeviceStatus;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.infrastructure.redis.DeviceOnlineService;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.SessionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Receives Huawei Cloud IoTDA rule-engine HTTP pushes (device.status / device.property) and feeds them into the
 * same pipeline as direct HTTP uploads. The IoTDA node_id is our device_code; data goes to the device's active session.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IotdaForwardService {
    public static final String TOKEN_HEADER = "X-Iotda-Token";
    static final String SERVICE_EMG = "emg";
    static final String SERVICE_STATUS = "status";
    static final String TRANSPORT = "IOTDA";

    private final MyoGuardProperties props;
    private final DeviceRepository deviceRepository;
    private final SessionRepository sessionRepository;
    private final DeviceOnlineService online;
    private final IngestService ingestService;

    public Map<String, Object> handle(String token, JsonNode body) {
        MyoGuardProperties.Iotda cfg = props.getIotda();
        if (!cfg.isEnabled()) {
            throw new BizException(ErrorCode.FORBIDDEN, "IoTDA forwarding is disabled");
        }
        if (cfg.getForwardToken().isBlank() || token == null || !MessageDigest.isEqual(
                cfg.getForwardToken().getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
            throw new BizException(ErrorCode.UNAUTHORIZED, "invalid IoTDA forward token");
        }
        String resource = body.path("resource").asText("");
        JsonNode data = body.path("notify_data");
        DeviceEntity d = device(data.path("header"));
        Map<String, Object> out = new LinkedHashMap<>();
        // status first (a device.status OFFLINE clears the live record), then tag the channel
        out.put("transport", TRANSPORT);
        out.put("deviceId", d.getId());
        out.put("resource", resource);
        switch (resource) {
            case "device.status" -> out.put("status", status(d, data.path("body").path("status").asText("")));
            case "device.property" -> {
                for (JsonNode svc : data.path("body").path("services")) {
                    String id = svc.path("service_id").asText("");
                    JsonNode p = svc.path("properties");
                    if (SERVICE_STATUS.equals(id)) {
                        heartbeat(d, p);
                    } else if (SERVICE_EMG.equals(id)) {
                        out.put("sessionId", emg(d, p));
                    }
                }
            }
            default -> throw new BizException(ErrorCode.INVALID_PARAM, "unsupported IoTDA resource: " + resource);
        }
        online.markTransport(d.getId(), TRANSPORT);
        return out;
    }

    private DeviceEntity device(JsonNode header) {
        String nodeId = header.path("node_id").asText("");
        if (nodeId.isBlank()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "notify_data.header.node_id is required");
        }
        DeviceEntity d = deviceRepository.lambdaQuery().eq(DeviceEntity::getDeviceCode, nodeId).one();
        if (d == null) {
            throw new BizException(ErrorCode.DEVICE_NOT_FOUND, "no device with deviceCode " + nodeId);
        }
        return d;
    }

    private String status(DeviceEntity d, String status) {
        boolean up = "ONLINE".equalsIgnoreCase(status);
        if (up) {
            online.heartbeat(d.getId(), null, null, null);
        } else {
            online.offline(d.getId());
        }
        String s = (up ? DeviceStatus.ONLINE : DeviceStatus.OFFLINE).name();
        deviceRepository.lambdaUpdate()
                .set(up, DeviceEntity::getLastSeen, LocalDateTime.now(JacksonConfig.ZONE))
                .set(DeviceEntity::getStatus, s)
                .eq(DeviceEntity::getId, d.getId()).update();
        return s;
    }

    private void heartbeat(DeviceEntity d, JsonNode p) {
        Integer battery = p.hasNonNull("battery") ? p.get("battery").asInt() : null;
        Integer signal = p.hasNonNull("signal") ? p.get("signal").asInt() : null;
        String fw = p.hasNonNull("firmwareVersion") ? p.get("firmwareVersion").asText() : null;
        online.heartbeat(d.getId(), battery, signal, fw);
        deviceRepository.lambdaUpdate()
                .set(DeviceEntity::getLastSeen, LocalDateTime.now(JacksonConfig.ZONE))
                .set(battery != null, DeviceEntity::getBattery, battery)
                .set(fw != null, DeviceEntity::getFirmwareVersion, fw)
                .set(DeviceEntity::getStatus, DeviceStatus.ONLINE.name())
                .eq(DeviceEntity::getId, d.getId()).update();
    }

    /** Returns the session the chunk went to, or null when the device has no active session (chunk dropped). */
    private Long emg(DeviceEntity d, JsonNode p) {
        SessionEntity s = sessionRepository.activeOnDevice(d.getId(), null);
        online.touch(d.getId(), s == null ? null : s.getId());
        if (s == null) {
            return null;
        }
        Map<String, float[]> channels = new LinkedHashMap<>();
        p.path("channels").fields().forEachRemaining(e -> {
            float[] v = new float[e.getValue().size()];
            for (int i = 0; i < v.length; i++) {
                v[i] = (float) e.getValue().get(i).asDouble();
            }
            channels.put(e.getKey(), v);
        });
        if (channels.isEmpty()) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "emg.channels is empty");
        }
        ingestService.ingestForwarded(s.getId(), d.getId(),
                p.hasNonNull("samplingRate") ? p.get("samplingRate").asInt() : null, channels,
                p.hasNonNull("sequence") ? p.get("sequence").asLong() : null,
                p.hasNonNull("timestamp") ? p.get("timestamp").asLong() : null);
        return s.getId();
    }
}
