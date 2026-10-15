package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.common.BizException;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.SimulateRequest;
import com.myoguard.integration.ai.dto.SimulateResponse;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Built-in virtual device (contract 7.4.1). Every tick (250 ms) it requests 250 ms of signal from the
 * Python simulator, advancing virtualStartSecond by tick × timeScale, and feeds it into the same
 * {@link IngestService} entry used by real devices.
 */
@Slf4j
@Service
public class SimulationService {
    private final ScheduledExecutorService scheduler;
    private final Map<Long, SimTask> tasks = new ConcurrentHashMap<>();
    private final AiClient aiClient;
    private final IngestService ingestService;
    private final SessionRuntimeRegistry registry;
    private final int tickMs;

    public SimulationService(MyoGuardProperties props, AiClient aiClient, IngestService ingestService,
                             SessionRuntimeRegistry registry) {
        this.aiClient = aiClient;
        this.ingestService = ingestService;
        this.registry = registry;
        this.tickMs = props.getSimulation().getTickMs();
        AtomicInteger n = new AtomicInteger();
        this.scheduler = Executors.newScheduledThreadPool(Math.max(1, props.getSimulation().getThreads()), r -> {
            Thread t = new Thread(r, "simulation-" + n.incrementAndGet());
            t.setDaemon(true);
            return t;
        });
    }

    static final class SimTask {
        final Long sessionId;
        final int samplingRate;
        final double timeScale;
        final int seed;
        volatile String profile;
        volatile double pointer;
        volatile boolean paused;
        volatile ScheduledFuture<?> future;
        volatile long lastErrorLogMs;
        volatile long ticks;
        volatile long failures;

        SimTask(Long sessionId, int samplingRate, String profile, double timeScale, double startSecond, int seed) {
            this.sessionId = sessionId;
            this.samplingRate = samplingRate;
            this.profile = profile;
            this.timeScale = timeScale;
            this.pointer = startSecond;
            this.seed = seed;
        }
    }

    public synchronized void start(Long sessionId, int samplingRate, String profile, double timeScale, double startSecond, int seed) {
        stop(sessionId);
        SimTask task = new SimTask(sessionId, samplingRate, profile, timeScale, startSecond, seed);
        task.future = scheduler.scheduleAtFixedRate(() -> tick(task), 0, tickMs, TimeUnit.MILLISECONDS);
        tasks.put(sessionId, task);
        log.info("Simulation started: session={} profile={} timeScale={} startSecond={} seed={}",
                sessionId, profile, timeScale, startSecond, seed);
    }

    public synchronized boolean stop(Long sessionId) {
        SimTask t = tasks.remove(sessionId);
        if (t != null && t.future != null) {
            t.future.cancel(false);
            log.info("Simulation stopped: session={} ticks={} failures={} virtualSecond={}",
                    sessionId, t.ticks, t.failures, Math.round(t.pointer));
            return true;
        }
        return false;
    }

    public void pause(Long sessionId) {
        SimTask t = tasks.get(sessionId);
        if (t != null) t.paused = true;
    }

    public void resume(Long sessionId) {
        SimTask t = tasks.get(sessionId);
        if (t != null) t.paused = false;
    }

    public boolean isRunning(Long sessionId) {
        return tasks.containsKey(sessionId);
    }

    public String profile(Long sessionId) {
        SimTask t = tasks.get(sessionId);
        return t == null ? null : t.profile;
    }

    /** Switches the generator profile (e.g. to RECOVERY after an intervention), restarting its virtual time. */
    public void switchProfile(Long sessionId, String profile, double pointer) {
        SimTask t = tasks.get(sessionId);
        if (t != null) {
            t.profile = profile;
            t.pointer = pointer;
            SessionRuntime rt = registry.get(sessionId);
            if (rt != null) rt.setSimulationProfile(profile);
            log.info("Simulation profile switched: session={} profile={}", sessionId, profile);
        }
    }

    private void tick(SimTask task) {
        if (task.paused) {
            return;
        }
        SessionRuntime rt = registry.get(task.sessionId);
        if (rt == null) {
            stop(task.sessionId);
            return;
        }
        if (rt.getStatus() != SessionStatus.RUNNING) {
            return;
        }
        try {
            double start = task.pointer;
            SimulateResponse resp = aiClient.simulate(SimulateRequest.builder()
                    .profile(task.profile)
                    .samplingRate(task.samplingRate)
                    .virtualStartSecond(start)
                    .durationMs(tickMs)
                    .timeScale(task.timeScale)
                    .seed(task.seed)
                    .channels(rt.getChannels())
                    .build());
            task.pointer = resp.getVirtualEndSecond() != null ? resp.getVirtualEndSecond()
                    : start + tickMs / 1000.0 * task.timeScale;
            task.ticks++;
            if (resp.getChannels() != null && !resp.getChannels().isEmpty()) {
                ingestService.ingestInternal(task.sessionId, mapToSessionChannels(resp.getChannels(), rt.getChannels()));
            }
        } catch (BizException e) {
            task.failures++;
            long now = System.currentTimeMillis();
            if (now - task.lastErrorLogMs > 15_000) {
                task.lastErrorLogMs = now;
                log.warn("[{}] simulation tick failed for session {}: {}", e.getErrorCode().getCode(), task.sessionId, e.getMessage());
            }
        } catch (Exception e) {
            task.failures++;
            long now = System.currentTimeMillis();
            if (now - task.lastErrorLogMs > 15_000) {
                task.lastErrorLogMs = now;
                log.warn("simulation tick error for session {}: {}", task.sessionId, e.toString());
            }
        }
    }

    /**
     * Safety net: the request carries the session channels, so Python normally returns exactly them. If an older
     * AI service returns only LEFT / RIGHT, channels with the same name pass through and the others are filled
     * alternately from LEFT / RIGHT (CH1←LEFT, CH2←RIGHT, …).
     */
    static Map<String, float[]> mapToSessionChannels(Map<String, float[]> generated, java.util.List<String> sessionChannels) {
        if (sessionChannels == null || sessionChannels.isEmpty() || generated.keySet().containsAll(sessionChannels)) {
            return generated;
        }
        float[] left = generated.getOrDefault("LEFT", generated.values().iterator().next());
        float[] right = generated.getOrDefault("RIGHT", left);
        Map<String, float[]> out = new java.util.LinkedHashMap<>();
        for (int i = 0; i < sessionChannels.size(); i++) {
            String ch = sessionChannels.get(i);
            float[] v = generated.get(ch);
            out.put(ch, v != null ? v : (i % 2 == 0 ? left : right).clone());
        }
        return out;
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
    }
}
