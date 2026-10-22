package com.myoguard.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Pattern;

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
    private final ForecastService forecastService;
    private volatile Map<String, Object> cached;
    private volatile long cachedAt;

    public SystemService(DatabaseProbe databaseProbe, RealtimeStateService redisProbe, AiClient aiClient,
                         KnowledgeClient knowledgeClient, SignalStorage storage, MyoGuardProperties props, Environment env,
                         ObjectProvider<BuildProperties> build, ForecastService forecastService) {
        this.databaseProbe = databaseProbe;
        this.redisProbe = redisProbe;
        this.aiClient = aiClient;
        this.knowledgeClient = knowledgeClient;
        this.storage = storage;
        this.props = props;
        this.env = env;
        this.build = build.getIfAvailable();
        this.forecastService = forecastService;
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
        m.put("deployment", deployment());
        return m;
    }

    /** Where each infrastructure dependency actually runs, so the cloud page can label nodes honestly. */
    private Map<String, Object> deployment() {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("mysqlHost", hostOf(env.getProperty("spring.datasource.url", "")));
        d.put("redisHost", env.getProperty("spring.data.redis.host", ""));
        d.put("ecsZone", ecsZone()); // e.g. cn-north-4a when running on a Huawei Cloud ECS, otherwise null
        d.put("storageType", storage.storageType());
        MyoGuardProperties.Obs obs = props.getStorage().getObs();
        d.put("obsConfigured", obs != null && !obs.getEndpoint().isBlank() && !obs.getBucket().isBlank());
        d.put("storageHealth", storage.healthCheck()); // OK | CHECKING | ERROR: ... (OBS only; local storage is always OK)
        d.put("forecastEnabled", forecastService.isEnabled());
        d.put("forecastValidated", forecastService.isValidated());
        d.put("iotdaEnabled", props.getIotda().isEnabled() && !props.getIotda().getForwardToken().isBlank());
        String agentToken = props.getAgent().getToolsToken();
        d.put("agentToolsEnabled", agentToken != null && !agentToken.isBlank());
        String videos = props.getCoach().getVideos() == null ? "" : props.getCoach().getVideos();
        d.put("coachVideoCount", Arrays.stream(videos.split(",")).filter(s -> s.indexOf('=') > 0).count());
        Map<String, Object> kn = knowledgeClient.details();
        d.put("llm", kn.getOrDefault("llm", null));
        d.put("llmModel", kn.getOrDefault("llmModel", null));
        return d;
    }

    private static final Pattern HUAWEI_AZ = Pattern.compile("^[a-z]{2}-[a-z]+-\\d+[a-z]$");
    private static final ObjectMapper JSON = new ObjectMapper();
    private volatile String ecsZone;
    private volatile long ecsCheckedAt;

    /**
     * Availability zone (e.g. cn-north-4a) of the Huawei Cloud ECS this process runs on, or null when it does not run
     * on an ECS or the instance metadata service does not answer. The OpenStack-style metadata API is documented at
     * support.huaweicloud.com (ecs_03_0166). To avoid mistaking another OpenStack cloud for it, the answer must carry an
     * instance uuid, a zone, and a Huawei marker: {@code meta["metering.cloudServiceType"]} starting with "hws." or a
     * zone in Huawei's naming. Cached for 10 minutes, so the short timeout on a machine outside the cloud is paid
     * rarely. (The instance's security group must keep the default outbound rule TCP 80 to 169.254.0.0/16.)
     */
    private String ecsZone() {
        long now = System.currentTimeMillis();
        if (ecsCheckedAt != 0 && now - ecsCheckedAt < 600_000) {
            return ecsZone;
        }
        String zone = null;
        try {
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(400)).build();
            HttpResponse<String> r = client.send(
                    HttpRequest.newBuilder(URI.create("http://169.254.169.254/openstack/latest/meta_data.json"))
                            .timeout(Duration.ofMillis(600)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() == 200) {
                JsonNode n = JSON.readTree(r.body());
                String az = n.path("availability_zone").asText("");
                boolean huawei = n.path("meta").path("metering.cloudServiceType").asText("").startsWith("hws.")
                        || HUAWEI_AZ.matcher(az).matches();
                if (n.hasNonNull("uuid") && !az.isBlank() && huawei) {
                    zone = az;
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception ignore) {
            // not running on an ECS
        }
        ecsZone = zone;
        ecsCheckedAt = now;
        return zone;
    }

    private static String hostOf(String jdbcUrl) {
        java.util.regex.Matcher mt = java.util.regex.Pattern.compile("//([^:/?]+)").matcher(jdbcUrl);
        return mt.find() ? mt.group(1) : "";
    }
}
