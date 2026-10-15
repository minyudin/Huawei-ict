package com.myoguard.application.realtime;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Fixed-capacity ring buffer per channel with an absolute sample counter (all channels advance together).
 * Not thread-safe: guarded by the session ingest lock.
 */
public class MultiChannelRingBuffer {
    private final List<String> channels;
    private final Map<String, float[]> rings = new LinkedHashMap<>();
    private final int capacity;
    private long total;

    public MultiChannelRingBuffer(List<String> channels, int capacity, long startAbsolute) {
        this.channels = List.copyOf(channels);
        this.capacity = capacity;
        this.total = startAbsolute;
        for (String ch : channels) {
            rings.put(ch, new float[capacity]);
        }
    }

    public long total() {
        return total;
    }

    public int capacity() {
        return capacity;
    }

    /** Oldest absolute index still available. */
    public long oldestAvailable() {
        return Math.max(0, total - capacity);
    }

    public void append(Map<String, float[]> data) {
        int n = data.get(channels.get(0)).length;
        for (String ch : channels) {
            float[] src = data.get(ch);
            float[] ring = rings.get(ch);
            int from = Math.max(0, n - capacity);
            for (int i = from; i < n; i++) {
                ring[(int) ((total + i) % capacity)] = src[i];
            }
        }
        total += n;
    }

    /** Copies [startAbs, startAbs+len) per channel; caller guarantees the range is available. */
    public Map<String, float[]> extract(long startAbs, int len) {
        Map<String, float[]> out = new LinkedHashMap<>();
        for (String ch : channels) {
            float[] ring = rings.get(ch);
            float[] dst = new float[len];
            for (int i = 0; i < len; i++) {
                dst[i] = ring[(int) ((startAbs + i) % capacity)];
            }
            out.put(ch, dst);
        }
        return out;
    }
}
