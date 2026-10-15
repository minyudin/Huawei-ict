package com.myoguard.application.realtime;

/**
 * Virtual session time: wall-clock time spent RUNNING (pauses excluded) multiplied by the current
 * timeScale (1 for real devices; simulation sets it). Scale changes are folded in incrementally.
 */
public class VirtualClock {
    private double baseSeconds;
    private long markMs;
    private double scale = 1.0;
    private boolean running;

    public VirtualClock(double initialSeconds, double scale) {
        this.baseSeconds = Math.max(0, initialSeconds);
        this.scale = scale <= 0 ? 1.0 : scale;
    }

    public synchronized void start() {
        if (!running) {
            markMs = System.currentTimeMillis();
            running = true;
        }
    }

    public synchronized void pause() {
        fold();
        running = false;
    }

    public synchronized boolean isRunning() {
        return running;
    }

    public synchronized double nowSeconds() {
        if (!running) {
            return baseSeconds;
        }
        return baseSeconds + (System.currentTimeMillis() - markMs) / 1000.0 * scale;
    }

    public synchronized double scale() {
        return scale;
    }

    public synchronized void setScale(double newScale) {
        fold();
        this.scale = newScale <= 0 ? 1.0 : newScale;
    }

    /** Moves virtual time forward (never backward), e.g. simulation started at startSecond. */
    public synchronized void advanceTo(double seconds) {
        fold();
        if (seconds > baseSeconds) {
            baseSeconds = seconds;
        }
    }

    private void fold() {
        if (running) {
            long t = System.currentTimeMillis();
            baseSeconds += (t - markMs) / 1000.0 * scale;
            markMs = t;
        }
    }
}
