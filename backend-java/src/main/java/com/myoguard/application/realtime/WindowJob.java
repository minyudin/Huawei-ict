package com.myoguard.application.realtime;

import java.util.Map;

/**
 * One inference window.
 *
 * @param startSample   absolute sample index of the first sample (data time)
 * @param timestampMs   wall-clock time when the window was cut
 * @param elapsedSecond virtual session second at the window end
 */
public record WindowJob(int windowIndex, String windowId, long startSample, int length, int samplingRate,
                        Map<String, float[]> channels, long timestampMs, double elapsedSecond) {

    public long windowStartMs() {
        return startSample * 1000L / samplingRate;
    }

    public long windowEndMs() {
        return (startSample + length) * 1000L / samplingRate;
    }
}
