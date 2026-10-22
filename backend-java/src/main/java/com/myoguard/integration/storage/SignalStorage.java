package com.myoguard.integration.storage;

import java.util.List;
import java.util.Map;

/**
 * Raw EMG storage abstraction (decoupling spec section 9). Business code only keeps the returned
 * storage key; LocalFileSignalStorage and ObsSignalStorage are interchangeable via
 * {@code myoguard.storage.type}.
 */
public interface SignalStorage {
    record StoredFile(String channel, String path) {
    }

    String storageType();

    /** Prepares storage for a live session (idempotent; appends to existing data). Returns storage key. */
    String open(Long sessionId, List<String> channels, int samplingRate);

    /** Appends float32 samples per channel. */
    void append(Long sessionId, Map<String, float[]> samples);

    /** Replaces all data of the session (file import). Returns storage key. */
    String writeAll(Long sessionId, Map<String, float[]> data, int samplingRate);

    /** Flushes, closes and finalizes the files (NPY header) and writes metadata.json. */
    void finalizeSession(Long sessionId, Map<String, Object> metadata);

    long sampleCount(Long sessionId, String channel);

    /** Reads up to {@code count} samples starting at {@code startSample}; shorter at the end of data. */
    float[] read(Long sessionId, String channel, long startSample, int count);

    List<StoredFile> files(Long sessionId, List<String> channels);

    /**
     * Whether the backing store is usable: "OK", "CHECKING" (no answer yet) or "ERROR: ...". Must be cheap and
     * non-blocking (it is read by /system/info); local storage is always OK.
     */
    default String healthCheck() {
        return "OK";
    }
}
