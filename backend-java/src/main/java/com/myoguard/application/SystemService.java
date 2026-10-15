package com.myoguard.application;

import com.myoguard.config.MyoGuardProperties;
import com.myoguard.infrastructure.probe.DatabaseProbe;
import com.myoguard.infrastructure.redis.RealtimeStateService;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.AiHealth;
import com.myoguard.integration.knowledge.KnowledgeClient;
import com.myoguard.integration.storage.SignalStorage;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

import java.lang.management.ManagementFactory;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/** System health (21.1) and info (21.2). Health probes run in parallel and are cached for 5 s. */
@Service
public class SystemService {
    private final DatabaseProbe databaseProbe;
    private final RealtimeStateService redisProbe;
    private final AiClient aiClient;
    private final KnowledgeClient knowledgeClient;
    private final SignalStorage storage;
    private final MyoGuardProperties props;
    private final Environment env;
    private final BuildProperties build;
    private volatile Map<String, Object> cached;
    private volatile long cachedAt;

    public SystemService(DatabaseProbe databaseProbe, RealtimeStateService redisProbe, AiClient aiClient,
                         KnowledgeClient knowledgeClient, SignalStorage storage, MyoGuardProperties props, Environment env,
                         ObjectProvider<BuildProperties> build) {
        this.databaseProbe = databaseProbe;
        this.redisProbe = redisProbe;
        this.aiClient = aiClient;
        this.knowledgeClient = knowledgeClient;
        this.storage = storage;
        this.props = props;
        this.env = env;
        this.build = build.getIfAvailable();
    }

    private static String up(boolean b) {
        return b ? "UP" : "DOWN";
    }

    public Map<String, Object> health() {
        Map<String, Object> c = cached;
        if (c != null && System.currentTimeMillis() - cachedAt < 5000) {
            return c;
        }
        CompletableFuture<Boolean> mysql = CompletableFuture.supplyAsync(databaseProbe::isUp);
        CompletableFuture<Boolean> redis = CompletableFuture.supplyAsync(redisProbe::ping);
        CompletableFuture<AiHealth> ai = CompletableFuture.supplyAsync(() -> {
            try {
                return aiClient.health();
            } catch (Exception e) {
                return null;
            }
        });
        CompletableFuture<Boolean> kn = CompletableFuture.supplyAsync(knowledgeClient::isUp);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("java", "UP");
        m.put("mysql", up(mysql.join()));
        m.put("redis", up(redis.join()));
        AiHealth h = ai.join();
        m.put("pythonAi", up(h != null && "UP".equalsIgnoreCase(h.getStatus())));
        m.put("knowledge", up(kn.join()));
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("modelLoaded", h == null ? null : h.getModelLoaded());
        details.put("modelVersion", h == null ? null : h.getModelVersion());
        details.put("knowledgeProvider", knowledgeClient.provider());
        details.put("storageType", storage.storageType());
        m.put("details", details);
        cached = m;
        cachedAt = System.currentTimeMillis();
        return m;
    }

    public Map<String, Object> info() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", "MyoGuard Backend");
        m.put("version", build != null ? build.getVersion() : props.getAppVersion());
        m.put("environment", String.join(",", Arrays.asList(env.getActiveProfiles())));
        m.put("buildTime", build != null && build.getTime() != null ? build.getTime().toString() : null);
        m.put("startedAt", Instant.ofEpochMilli(ManagementFactory.getRuntimeMXBean().getStartTime()).toString());
        m.put("javaVersion", System.getProperty("java.version"));
        m.put("springBootVersion", org.springframework.boot.SpringBootVersion.getVersion());
        m.put("apiVersion", "v1.1");
        m.put("knowledgeProvider", knowledgeClient.provider());
        m.put("storageType", storage.storageType());
        return m;
    }
}
