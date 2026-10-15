package com.myoguard.integration.storage;

import com.myoguard.config.MyoGuardProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * Huawei Cloud OBS storage (stub). Selected with myoguard.storage.type=OBS. The OBS SDK is not part of
 * the local build; implement upload/download with esdk-obs-java when deploying to Huawei Cloud.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "myoguard.storage.type", havingValue = "OBS")
public class ObsSignalStorage implements SignalStorage {
    private final MyoGuardProperties.Obs cfg;

    public ObsSignalStorage(MyoGuardProperties props) {
        this.cfg = props.getStorage().getObs();
        log.warn("ObsSignalStorage is a stub (bucket={}); raw EMG will not be persisted", cfg.getBucket());
    }

    private UnsupportedOperationException todo() {
        return new UnsupportedOperationException("OBS storage not implemented yet");
    }

    @Override
    public String storageType() {
        return "OBS";
    }

    @Override
    public String open(Long sessionId, List<String> channels, int samplingRate) {
        return "obs://" + cfg.getBucket() + "/sessions/" + sessionId;
    }

    @Override
    public void append(Long sessionId, Map<String, float[]> samples) {
        // stub: data is not persisted
    }

    @Override
    public String writeAll(Long sessionId, Map<String, float[]> data, int samplingRate) {
        throw todo();
    }

    @Override
    public void finalizeSession(Long sessionId, Map<String, Object> metadata) {
        // stub
    }

    @Override
    public long sampleCount(Long sessionId, String channel) {
        return 0;
    }

    @Override
    public float[] read(Long sessionId, String channel, long startSample, int count) {
        return new float[0];
    }

    @Override
    public List<StoredFile> files(Long sessionId, List<String> channels) {
        return channels.stream().map(c -> new StoredFile(c, "obs://" + cfg.getBucket() + "/sessions/" + sessionId + "/raw_" + c + ".npy")).toList();
    }
}
