package com.myoguard.application.support;

import java.util.LinkedHashMap;
import java.util.Map;

/** Small signal helpers (display down-sampling only; all signal processing lives in Python). */
public final class Signals {
    private Signals() {
    }

    /** Keeps every {@code factor}-th sample. */
    public static float[] decimate(float[] v, int factor) {
        if (factor <= 1) {
            return v;
        }
        int n = (v.length + factor - 1) / factor;
        float[] out = new float[n];
        for (int i = 0; i < n; i++) {
            out[i] = v[i * factor];
        }
        return out;
    }

    public static Map<String, float[]> decimate(Map<String, float[]> channels, int factor) {
        Map<String, float[]> out = new LinkedHashMap<>();
        channels.forEach((k, v) -> out.put(k, decimate(v, factor)));
        return out;
    }

    /** Factor so that samplingRate / factor ≤ maxRate. */
    public static int factorFor(int samplingRate, int maxRate) {
        return Math.max(1, (int) Math.ceil(samplingRate / (double) maxRate));
    }
}
