package com.myoguard.application;

import com.myoguard.application.realtime.PredictionDispatcher;
import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.realtime.SessionStateWriter;
import com.myoguard.application.realtime.WindowJob;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Signals;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.dto.ChunkRequest;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.infrastructure.redis.DeviceOnlineService;
import com.myoguard.integration.storage.SignalStorage;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.PasswordService;
import com.myoguard.vo.ChunkAckVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Single data entry for real devices (POST /emg/chunks) and the built-in virtual device (simulation).
 * Appends raw samples to storage, buffers per channel, pushes EMG_FRAME (≤250 Hz) and cuts 2 s / 1 s
 * windows that are submitted to the asynchronous inference dispatcher.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IngestService {
    private final SessionRuntimeRegistry registry;
    private final PredictionDispatcher dispatcher;
    private final SignalStorage storage;
    private final RealtimePublisher publisher;
    private final DeviceOnlineService deviceOnline;
    private final DeviceRepository deviceRepository;
    private final PasswordService passwordService;
    private final AccessGuard guard;
    private final SessionStateWriter stateWriter;
    private final MyoGuardProperties props;

    /** HTTP entry: authenticates (JWT owner or X-Device-Secret of the session's device), then ingests. */
    public ChunkAckVO ingestChunk(ChunkRequest req, CurrentUser principal) {
        SessionRuntime rt = activeRuntime(req.getSessionId());
        if (principal.device()) {
            Long deviceId = req.getDeviceId() != null ? req.getDeviceId() : rt.getDeviceId();
            if (deviceId == null) {
                throw new BizException(ErrorCode.UNAUTHORIZED, "deviceId required for device-secret authentication");
            }
            DeviceEntity d = deviceRepository.getById(deviceId);
            if (d == null) {
                throw new BizException(ErrorCode.DEVICE_NOT_FOUND, "device " + deviceId + " not found");
            }
            if (!passwordService.matchesSecret(principal.deviceSecret(), d.getSecretHash())) {
                throw new BizException(ErrorCode.UNAUTHORIZED, "invalid device secret");
            }
            if (rt.getDeviceId() != null && !rt.getDeviceId().equals(deviceId)) {
                throw new BizException(ErrorCode.FORBIDDEN, "device is not assigned to this session");
            }
            // session without an assigned device: only a device bound to the session owner may stream into it
            if (rt.getDeviceId() == null && (d.getBoundUserId() == null || !d.getBoundUserId().equals(rt.getUserId()))) {
                throw new BizException(ErrorCode.FORBIDDEN, "device is not assigned to this session and not bound to its owner");
            }
        } else if (!principal.userId().equals(rt.getUserId())) {
            guard.checkSession(principal, guard.requireSession(rt.getSessionId()));
        }
        if (req.getSamplingRate() != null && req.getSamplingRate() != rt.getSamplingRate()) {
            throw new BizException(ErrorCode.SAMPLING_RATE_INVALID,
                    "samplingRate " + req.getSamplingRate() + " does not match session samplingRate " + rt.getSamplingRate());
        }
        long bufferedSamples = ingest(rt, req.getChannels(), req.getSequence(), req.getTimestamp());
        return new ChunkAckVO(true, req.getSequence() == null ? 0 : req.getSequence(), bufferedSamples);
    }

    /** Platform-forwarded entry (IoTDA rule engine): the platform authenticated the device, the caller resolved its session. */
    public long ingestForwarded(Long sessionId, Long deviceId, Integer samplingRate, Map<String, float[]> channels,
                                Long sequence, Long timestamp) {
        SessionRuntime rt = activeRuntime(sessionId);
        if (rt.getDeviceId() != null && !rt.getDeviceId().equals(deviceId)) {
            throw new BizException(ErrorCode.FORBIDDEN, "device is not assigned to this session");
        }
        if (samplingRate != null && samplingRate != rt.getSamplingRate()) {
            throw new BizException(ErrorCode.SAMPLING_RATE_INVALID,
                    "samplingRate " + samplingRate + " does not match session samplingRate " + rt.getSamplingRate());
        }
        return ingest(rt, channels, sequence, timestamp);
    }

    /** Internal entry for the virtual device. */
    public void ingestInternal(Long sessionId, Map<String, float[]> channels) {
        SessionRuntime rt = registry.get(sessionId);
        if (rt == null || rt.getStatus() != SessionStatus.RUNNING) {
            return;
        }
        ingest(rt, channels, null, null);
    }

    private SessionRuntime activeRuntime(Long sessionId) {
        SessionRuntime rt = registry.get(sessionId);
        if (rt == null) {
            SessionEntity s = guard.requireSession(sessionId);
            SessionStatus st = SessionStatus.valueOf(s.getStatus());
            if (st == SessionStatus.FINISHED || st == SessionStatus.CANCELLED) {
                throw new BizException(ErrorCode.SESSION_ALREADY_FINISHED, "session " + sessionId + " is " + st);
            }
            if (st != SessionStatus.RUNNING || SessionRuntimeRegistry.parseChannels(s.getChannels()).isEmpty()) {
                throw new BizException(ErrorCode.SESSION_NOT_RUNNING, "session " + sessionId + " is " + st);
            }
            if ("FILE_IMPORT".equals(s.getSourceType())) {
                throw new BizException(ErrorCode.SESSION_NOT_RUNNING, "file-import session does not accept live chunks");
            }
            rt = registry.getOrCreate(s);
            rt.getClock().start();
        }
        if (rt.getStatus() != SessionStatus.RUNNING) {
            throw new BizException(ErrorCode.SESSION_NOT_RUNNING, "session " + sessionId + " is " + rt.getStatus());
        }
        return rt;
    }

    private Map<String, float[]> validate(SessionRuntime rt, Map<String, float[]> channels) {
        if (channels == null || channels.isEmpty()) {
            throw new BizException(ErrorCode.CHANNEL_MISSING, "channels is empty");
        }
        Map<String, float[]> ordered = new LinkedHashMap<>();
        int len = -1;
        for (String ch : rt.getChannels()) {
            float[] v = channels.get(ch);
            if (v == null) {
                throw new BizException(ErrorCode.CHANNEL_MISSING, "channel " + ch + " missing (session channels " + rt.getChannels() + ")");
            }
            if (v.length == 0 || (len >= 0 && v.length != len)) {
                throw new BizException(ErrorCode.EMG_DATA_INVALID, "all channels must contain the same non-zero number of samples");
            }
            if (v.length > rt.getSamplingRate() * 5) {
                throw new BizException(ErrorCode.EMG_DATA_INVALID, "chunk too long (max 5 s per chunk)");
            }
            for (float x : v) {
                if (Float.isNaN(x) || Float.isInfinite(x)) {
                    throw new BizException(ErrorCode.EMG_DATA_INVALID, "channel " + ch + " contains NaN/Infinity");
                }
            }
            len = v.length;
            ordered.put(ch, v);
        }
        return ordered;
    }

    private long ingest(SessionRuntime rt, Map<String, float[]> raw, Long sequence, Long deviceTimestamp) {
        Map<String, float[]> data = validate(rt, raw);
        long now = System.currentTimeMillis();
        long buffered;
        synchronized (rt.getIngestLock()) {
            if (sequence != null) {
                Long last = rt.getLastSequence();
                if (last != null && sequence > last + 1) {
                    rt.getSequenceGaps().addAndGet(sequence - last - 1);
                    log.debug("session {} sequence gap: {} -> {}", rt.getSessionId(), last, sequence);
                }
                rt.setLastSequence(sequence);
            }
            storage.append(rt.getSessionId(), data);
            rt.getBuffer().append(data);
            long total = rt.getBuffer().total();
            // cut windows: [end - W, end) every step
            if (total - (rt.getNextWindowEnd() - rt.getWindowSize()) > rt.getBuffer().capacity()) {
                long newEnd = total - ((total - rt.getNextWindowEnd()) % rt.getStepSize());
                rt.setNextWindowEnd(Math.max(newEnd, rt.getBuffer().oldestAvailable() + rt.getWindowSize()));
            }
            while (total >= rt.getNextWindowEnd()) {
                long start = rt.getNextWindowEnd() - rt.getWindowSize();
                int idx = rt.getWindowIndex().getAndIncrement();
                WindowJob job = new WindowJob(idx, String.format("win-%06d", idx), start, rt.getWindowSize(),
                        rt.getSamplingRate(), rt.getBuffer().extract(start, rt.getWindowSize()), now, rt.elapsedSeconds());
                rt.setNextWindowEnd(rt.getNextWindowEnd() + rt.getStepSize());
                dispatcher.submit(rt, job);
            }
            buffered = Math.min(total, rt.getWindowSize());
        }
        if (publisher.hasSubscribers(rt.getSessionId())) {
            int factor = Signals.factorFor(rt.getSamplingRate(), props.getRealtime().getWsMaxSamplingRate());
            publisher.publishEmgFrame(rt.getSessionId(), deviceTimestamp != null ? deviceTimestamp : now,
                    new EmgFrame(rt.getSamplingRate() / factor, rt.getSamplingRate(), Signals.decimate(data, factor),
                            Math.round(rt.elapsedSeconds() * 10) / 10.0));
        }
        if (rt.getDeviceId() != null && now - rt.getLastDeviceTouchMs() > 1000) {
            rt.setLastDeviceTouchMs(now);
            deviceOnline.touch(rt.getDeviceId(), rt.getSessionId());
        }
        if (now - rt.getLastStatePersistMs() > 1000) {
            rt.setLastStatePersistMs(now);
            stateWriter.write(rt);
        }
        return buffered;
    }

    /** EMG_FRAME payload (contract 22.3): samplingRate is the rate of the (down-sampled) arrays. */
    public record EmgFrame(int samplingRate, int originalSamplingRate, Map<String, float[]> channels, double elapsedSeconds) {
    }
}
