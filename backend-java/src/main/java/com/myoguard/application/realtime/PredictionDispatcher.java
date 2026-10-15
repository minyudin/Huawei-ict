package com.myoguard.application.realtime;

import com.myoguard.common.BizException;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.PredictRequest;
import com.myoguard.integration.ai.dto.PredictResponse;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Asynchronous inference: bounded thread pool, at most one drain worker per session (keeps window order).
 * If more than {@code maxPendingWindows} windows are waiting for a session, the oldest are skipped.
 */
@Slf4j
@Component
public class PredictionDispatcher {
    private final ThreadPoolExecutor executor;
    private final AiClient aiClient;
    private final WindowResultHandler handler;
    private final int maxPending;
    private final String modelVersion;

    public PredictionDispatcher(MyoGuardProperties props, AiClient aiClient, WindowResultHandler handler) {
        this.aiClient = aiClient;
        this.handler = handler;
        this.maxPending = Math.max(1, props.getRealtime().getMaxPendingWindows());
        this.modelVersion = props.getAi().getModelVersion();
        int threads = Math.max(1, props.getRealtime().getPredictThreads());
        AtomicInteger n = new AtomicInteger();
        this.executor = new ThreadPoolExecutor(threads, threads, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(1000),
                r -> {
                    Thread t = new Thread(r, "predict-" + n.incrementAndGet());
                    t.setDaemon(true);
                    return t;
                }, new ThreadPoolExecutor.CallerRunsPolicy());
    }

    public void submit(SessionRuntime rt, WindowJob job) {
        boolean startWorker = false;
        synchronized (rt.getPending()) {
            rt.getPending().addLast(job);
            while (rt.getPending().size() > maxPending) {
                WindowJob dropped = rt.getPending().pollFirst();
                rt.getDroppedWindows().incrementAndGet();
                log.debug("session {} backlog > {}, skipped window {}", rt.getSessionId(), maxPending,
                        dropped == null ? "?" : dropped.windowId());
            }
            if (!rt.isProcessing()) {
                rt.setProcessing(true);
                startWorker = true;
            }
        }
        if (startWorker) {
            executor.execute(() -> drain(rt));
        }
    }

    private void drain(SessionRuntime rt) {
        while (true) {
            WindowJob job;
            synchronized (rt.getPending()) {
                job = rt.getPending().pollFirst();
                if (job == null) {
                    rt.setProcessing(false);
                    rt.getPending().notifyAll();
                    return;
                }
            }
            try {
                PredictResponse resp = aiClient.predict(PredictRequest.builder()
                        .sessionId(String.valueOf(rt.getSessionId()))
                        .windowId(job.windowId())
                        .samplingRate(job.samplingRate())
                        .channels(job.channels())
                        .modelVersion(modelVersion)
                        .returnFeatures(true)
                        .returnExplainability(false)
                        .build());
                if (!rt.isAiAvailable()) {
                    log.info("Python AI is reachable again (session {})", rt.getSessionId());
                }
                rt.setAiAvailable(true);
                rt.setLastAiError(null);
                handler.onResult(rt, job, resp);
            } catch (BizException e) {
                rt.setAiAvailable(false);
                rt.setLastAiError(e.getMessage());
                long now = System.currentTimeMillis();
                if (now - rt.getLastAiErrorLogMs() > 15_000) {
                    rt.setLastAiErrorLogMs(now);
                    log.warn("[{}] inference skipped for session {} window {}: {} (ingest continues)",
                            e.getErrorCode().getCode(), rt.getSessionId(), job.windowId(), e.getMessage());
                }
            } catch (Exception e) {
                log.error("window result handling failed for session {} window {}", rt.getSessionId(), job.windowId(), e);
            }
        }
    }

    /** Waits until the session has no pending or running inference (used before finishing). */
    public void awaitIdle(SessionRuntime rt, long timeoutMs) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        synchronized (rt.getPending()) {
            while ((rt.isProcessing() || !rt.getPending().isEmpty()) && System.currentTimeMillis() < deadline) {
                try {
                    rt.getPending().wait(Math.max(1, deadline - System.currentTimeMillis()));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }

    /** Drops pending windows (cancel). */
    public void clear(SessionRuntime rt) {
        synchronized (rt.getPending()) {
            rt.getPending().clear();
        }
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
    }
}
