package com.myoguard.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

/** All MyoGuard settings (application*.yml, prefix "myoguard"). */
@Data
@ConfigurationProperties(prefix = "myoguard")
public class MyoGuardProperties {
    private String appVersion = "1.1.0";
    private Cors cors = new Cors();
    private Jwt jwt = new Jwt();
    private Ai ai = new Ai();
    private Knowledge knowledge = new Knowledge();
    private Storage storage = new Storage();
    private Realtime realtime = new Realtime();
    private Risk risk = new Risk();
    private Simulation simulation = new Simulation();
    private Replay replay = new Replay();
    private Seed seed = new Seed();
    private Iotda iotda = new Iotda();
    private Forecast forecast = new Forecast();

    @Data
    public static class Cors {
        private List<String> allowedOrigins = new ArrayList<>(List.of("http://localhost:3000", "http://127.0.0.1:3000"));
    }

    @Data
    public static class Jwt {
        private String secret;
        private long expiresInSeconds = 86400;
        private String issuer = "myoguard";
    }

    @Data
    public static class Ai {
        private String baseUrl = "http://127.0.0.1:8000/internal/v1";
        private int connectTimeoutMs = 2000;
        private int readTimeoutMs = 15000;
        private int longReadTimeoutMs = 300000;
        private int healthTimeoutMs = 2000;
        private String modelVersion = "production";
    }

    @Data
    public static class Knowledge {
        private String provider = "local";
        private String baseUrl = "http://127.0.0.1:8001/internal/v1";
        private int connectTimeoutMs = 2000;
        private int readTimeoutMs = 90000;
        private int topK = 4;
        private int historySize = 10;
        private MaxKb maxkb = new MaxKb();
    }

    @Data
    public static class MaxKb {
        private String baseUrl = "";
        private String apiKey = "";
    }

    @Data
    public static class Storage {
        private String type = "LOCAL_FILE";
        private String root = "../data/sessions";
        private Obs obs = new Obs();
    }

    @Data
    public static class Obs {
        private String endpoint = "";
        private String bucket = "";
        private String accessKey = "";
        private String secretKey = "";
    }

    @Data
    public static class Realtime {
        private double windowSeconds = 2.0;
        private double stepSeconds = 1.0;
        private int maxPendingWindows = 3;
        private int predictThreads = 4;
        private int wsMaxSamplingRate = 250;
        private int redisStateTtlHours = 24;
        private int deviceOnlineTtlSeconds = 30;
    }

    @Data
    public static class Risk {
        private int highConsecutiveWindows = 3;
        private double eventDedupeVirtualSeconds = 120;
        /** no new risk event while an intervention created within this many virtual seconds is still open */
        private double openInterventionWindowVirtualSeconds = 600;
        private double sqiLowConfidenceThreshold = 40;
    }

    @Data
    public static class Simulation {
        private int tickMs = 250;
        private int threads = 4;
        private boolean switchToRecoveryOnIntervention = true;
    }

    @Data
    public static class Replay {
        private int frameIntervalMs = 200;
        private int pointsPerChannel = 50;
    }

    @Data
    public static class Seed {
        private boolean enabled = true;
        private String demoDeviceSecret = "demo-device-secret";
    }

    /** Huawei Cloud IoTDA: rule-engine HTTP push target (docs/MyoGuard_IoTDA接入说明.md). */
    @Data
    public static class Iotda {
        private boolean enabled = false;
        /** Shared token the IoTDA rule action sends in the X-Iotda-Token header; blank rejects every push. */
        private String forwardToken = "";
    }

    /** Pangu forecast model (ModelArts Studio) for "minutes until high risk", see docs/MyoGuard_盘古预测接入说明.md. */
    @Data
    public static class Forecast {
        private boolean enabled = false;
        /** API URL of the deployed Pangu-Predict-Reg-TS service (deployment detail page); a trailing "/" is added. */
        private String url = "";
        /** API Key auth (X-Apig-AppCode); when blank, IAM token auth is used. */
        private String apiKey = "";
        private Iam iam = new Iam();
        /** Resampling grid of the training CSV and the online context; must match the trained model. */
        private double stepSeconds = 30;
        private int contextLen = 48;
        private int predictionLen = 32;
        private double highThreshold = 61;
        /** Held-out MAE (minutes) measured with backend-ai/scripts/forecast_eval.py; null = not validated, never shown. */
        private Double maeMinutes;
        private double maxMaeMinutes = 5;
        private String modelName = "Pangu-Predict-Reg-TS";
        private int connectTimeoutMs = 3000;
        private int readTimeoutMs = 10000;
    }

    @Data
    public static class Iam {
        private String endpoint = "https://iam.cn-southwest-2.myhuaweicloud.com";
        private String domain = "";
        private String username = "";
        private String password = "";
        private String project = "cn-southwest-2";
    }
}
