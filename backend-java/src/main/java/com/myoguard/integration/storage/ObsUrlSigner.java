package com.myoguard.integration.storage;

import com.myoguard.config.MyoGuardProperties;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;

/**
 * Temporary signed GET URLs for objects in the OBS bucket (e.g. MetaStudio coach videos under {@code coach/}), so the
 * bucket can stay private. Works whenever the four OBS settings are filled in, whatever {@code myoguard.storage.type} is.
 */
@Component
public class ObsUrlSigner {
    private final MyoGuardProperties.Obs cfg;
    private volatile ObsObjectStore store;

    public ObsUrlSigner(MyoGuardProperties props) {
        this.cfg = props.getStorage().getObs();
    }

    public boolean isConfigured() {
        return notBlank(cfg.getEndpoint()) && notBlank(cfg.getBucket()) && notBlank(cfg.getAccessKey()) && notBlank(cfg.getSecretKey());
    }

    /** Signed URL of {@code key}, or null when OBS is not configured. */
    public String sign(String key, long seconds) {
        if (!isConfigured()) {
            return null;
        }
        ObsObjectStore s = store;
        if (s == null) {
            synchronized (this) {
                if (store == null) {
                    store = new ObsObjectStore(cfg);
                }
                s = store;
            }
        }
        return s.signedGetUrl(key, seconds);
    }

    private static boolean notBlank(String v) {
        return v != null && !v.isBlank();
    }

    @PreDestroy
    public void close() {
        ObsObjectStore s = store;
        if (s != null) {
            s.close();
        }
    }
}
