# MyoGuard backend-java

Spring Boot 3.2.5 business hub of MyoGuard (Java 17 language level, runs on JDK 21).
It is the only service exposed to the frontend: `/api/v1/*` (HTTP) and `/ws/session/{sessionId}?token=<JWT>` (WebSocket).
The interface contract is `MyoGuard_完整接口文档_v1.md` (v1.1); unified decisions are in `MyoGuard_文档统一基线.md`.

## Run

Prerequisites (local, native): MySQL 8.0.42 at `127.0.0.1:3307` (db `myoguard`, `myoguard/123456`), Redis at `127.0.0.1:6379` (password `123456`).
Optional: Python AI `127.0.0.1:8000`, knowledge-service `127.0.0.1:8001`. Without them the core still works: ingest, storage, sessions and reports keep running; inference is skipped and logged as `[6001]`, and knowledge chat returns 8001.

```powershell
cd myoguard/backend-java
mvn -DskipTests package
java -jar target/myoguard-backend.jar --spring.profiles.active=local
# or
mvn spring-boot:run -Dspring-boot.run.profiles=local
```

The schema (`src/main/resources/db/schema.sql`, `CREATE TABLE IF NOT EXISTS`) runs on every startup. Seed data is idempotent.

| Account | Password | Role |
|---|---|---|
| admin | admin123 | ADMIN |
| researcher | research123 | RESEARCHER |
| demo | demo123 | USER (nickname 演示用户, health profile, owns device MYO-001) |

Demo device: `MYO-001` "MyoGuard Prototype 01", EMG_PATCH, 2 channels, 1000 Hz, `X-Device-Secret: demo-device-secret`.
Only the SHA-256 hash is stored. A newly registered device returns a random `ds_...` secret once.

## Configuration

`application.yml` (defaults) + `application-local.yml` (local infra) + `application-prod.yml` (everything from environment variables:
`MYSQL_URL|MYSQL_HOST/PORT/DB`, `MYSQL_USERNAME`, `MYSQL_PASSWORD`, `REDIS_HOST/PORT/PASSWORD`, `MYOGUARD_JWT_SECRET`,
`MYOGUARD_AI_BASE_URL`, `MYOGUARD_KNOWLEDGE_PROVIDER`, `MYOGUARD_KNOWLEDGE_BASE_URL`, `MAXKB_BASE_URL`, `MAXKB_API_KEY`,
`MYOGUARD_STORAGE_TYPE`, `MYOGUARD_STORAGE_ROOT`, `OBS_*`, `MYOGUARD_CORS_ORIGINS`).

Main `myoguard.*` keys: `ai.base-url`, `ai.read-timeout-ms` (predict), `ai.long-read-timeout-ms` (evaluate/batch),
`knowledge.provider` (`local` | `maxkb`), `storage.type` (`LOCAL_FILE` | `OBS`), `storage.root` (default `../data/sessions`),
`realtime.window-seconds` (2), `realtime.step-seconds` (1), `realtime.max-pending-windows` (3), `realtime.ws-max-sampling-rate` (250),
`risk.high-consecutive-windows` (3), `risk.event-dedupe-virtual-seconds` (120), `risk.sqi-low-confidence-threshold` (40),
`simulation.tick-ms` (250), `simulation.switch-to-recovery-on-intervention` (true), `replay.frame-interval-ms` (200), `replay.points-per-channel` (50).

## Module map

```text
com.myoguard
├── controller/        REST controllers (DTO in, VO out, no business logic)
├── application/       services / orchestration
│   ├── realtime/      SessionRuntime, VirtualClock, ring buffer, PredictionDispatcher, SessionStateWriter
│   └── support/       AccessGuard (roles), Views (entity→VO), Signals (display down-sampling)
├── domain/            enums, RiskEngine (BaselineRiskEngine), FatigueStageTracker
├── repository/        repository interfaces (IService) + impl/ (MyBatis-Plus) + mapper/
├── entity/ dto/ vo/   entities / request DTOs / response VOs (kept separate)
├── integration/       ai (AiClient → Python), knowledge (Local/MaxKb KnowledgeClient), llm (LlmClient),
│                      storage (SignalStorage: LocalFileSignalStorage, ObsSignalStorage stub), http (RestClient factory)
├── infrastructure/    redis (RedisKeys: the only place keys are built; RealtimeStateService, SessionCacheService,
│                      DeviceOnlineService, TokenBlacklistService), realtime (RealtimePublisher),
│                      websocket (WebSocketRealtimePublisher, SessionWebSocketHandler), probe
├── security/          JWT (jjwt), AuthInterceptor (Bearer or X-Device-Secret on device endpoints), BCrypt
├── config/            properties, Jackson (Long→String, ISO+08:00 dates), MyBatis-Plus, CORS, WebSocket, executors
└── common/            ApiResponse {code,message,data,timestamp}, PageResult, ErrorCode (contract §25), exception handler
```

Redis keys: `myoguard:device:{id}:status`, `myoguard:session:{id}:state|buffer:{ch}|latest-ai|latest-risk|latest-sqi`,
`myoguard:replay:{id}:state`, `myoguard:auth:blacklist:{jti}`.

## Realtime pipeline

1. `POST /emg/chunks` (JWT owner or `X-Device-Secret`) and the internal virtual device both call `IngestService`.
2. Samples are validated (channels, equal length, finite values, sampling rate), then appended to `SignalStorage`
   (`data/sessions/{id}/raw_{CH}.f32.part`, converted to `raw_{CH}.npy` float32 plus `metadata.json` on finish)
   and to a per-session ring buffer.
3. `EMG_FRAME` is pushed down-sampled to ≤ 250 Hz. `samplingRate` is the rate of the pushed arrays; `originalSamplingRate` is also included.
4. Every new 1 s step with ≥ 2 s buffered produces a window. The `PredictionDispatcher` uses a bounded pool with one worker per session to keep window order. If more than 3 windows are pending, the oldest are skipped.
5. Each result goes through `AnalysisPipelineService`: SQI gating → RiskEngine → stage → `analysis_result` + `signal_quality_record` →
   risk event/intervention → Redis latest state → `AI_RESULT`, `FEATURE_UPDATE`, `RISK_UPDATE`, `SIGNAL_QUALITY`, `ALERT`.
6. Virtual time is wall time spent RUNNING (pauses excluded) × timeScale. Sitting duration = virtual seconds since start, or since the last completed intervention.
   Starting a simulation with `startSecond` moves virtual time forward to that second.
7. Simulation (`POST /sessions/{id}/simulation`, SIMULATION sessions only; it auto-starts a CREATED session) requests 250 ms of signal
   every 250 ms from Python `/simulate`, with `virtualStartSecond` advancing by 0.25 × timeScale. It stops on DELETE, finish, cancel, or delete, pauses on pause, and continues on resume.
   When an intervention is completed during a PROLONGED_SITTING simulation, the generator switches to `RECOVERY`.
8. Finish: stop simulation → wait ≤ 10 s for pending inference → finalize files → compute and store summary → `SESSION_STATUS`.
9. After a restart, sessions left RUNNING are set to PAUSED. Resume rebuilds the runtime and appends to the existing files.

### Risk (baseline doc §5)

```
riskScore = round(100 × (0.50·P + 0.20·min(MPR/0.15,1) + 0.15·min(sittingMin/90,1) + 0.15·BaselineDev))
BaselineDev = mean(|cur−base|/|base|) over rms, mdf, multiPeakRatio, symmetryIndex, clipped to [0,1]
no baseline → BaselineDev weight added to P (0.65·P)
0–30 LOW · 31–60 MEDIUM · 61–100 HIGH
```

Factors: `[{name,value,weight,normalized}]`. `SITTING_DURATION.value` is in minutes.
A window with SQI < 40 is stored with `lowConfidence=true`, keeps the previous risk, and does not update the stage or the HIGH counter.
Three consecutive HIGH windows create a `risk_event` and an automatic intervention (`STAND_AND_STRETCH`, Chinese text that includes the sitting minutes) and push an `ALERT` (data includes `riskEventId`, `interventionId`). Events within 120 virtual seconds of the previous one are suppressed.

### Fatigue stage (per window, `FatigueStageTracker`)

The rules use EMA-smoothed values (α = 0.3) of P and riskScore:
1. smoothed risk ≥ 61 → `HIGH_RISK`
2. peak smoothed P ≥ 0.6, current ≤ peak − 0.15, and current < 0.5 → `RECOVERY` (until smoothed P < 0.2)
3. smoothed P ≥ 0.6 → `FATIGUE_ACCUMULATION`
4. smoothed P ≥ 0.35 → `MILD_FATIGUE`
5. otherwise `NORMAL` during the first 600 virtual s of sitting, then `STABLE`

### Summary / report rules

- `fatigueStartSecond`: virtual second of the first of 3 consecutive good-quality FATIGUE windows.
- `highRiskDurationSeconds`: virtual time covered by HIGH windows.
- Averages exclude low-confidence windows.
- `keyFindings` are rule-based (Chinese). They compare the first and last 20 % of windows on MPR, MDF, RMS and P, check left/right RMS asymmetry, and report fatigue onset, high-risk time, alerts and interventions, MDF vs baseline, and signal quality.
- AI report: knowledge-service `/llm/report`. On failure the Java template text is returned with `generatedBy=TEMPLATE`.

## Notes on response shapes

- `Long` serialization: ID properties (`id`, `*Id`, `*Ids`) and any value beyond JavaScript's safe integer range (every snowflake ID, also inside maps/lists) are JSON strings; counters and epoch-millisecond timestamps stay numbers.
- Paged lists return `{records,page,pageSize,total,pages}`: sessions, analysis (pageSize ≤ 1000), experiments, devices, subjects, models, conversations.
- HTTP status follows the error code (400/401/403/404/409/503/500). The body is always `{code,message,data,timestamp}`.
- `POST /research/models/{id}/evaluate` waits up to ~170 s for Python. It returns the stored evaluation, or `status=RUNNING` if Python is still working; poll `GET .../evaluation` in that case.
- Extensions beyond the contract: `POST /models/sync`, `GET /replays/{id}`, `PUT/DELETE /research/experiments/{id}`, optional `experimentId` on sessions/subjects.
- Unique-key races (e.g. two concurrent registrations) return `1005 RESOURCE_CONFLICT`.

## Business rules added in the code review

- **Device ownership**: a USER can create a session only with a free device or one bound to the session owner. Device-secret uploads into a session that has no assigned device are accepted only from a device bound to the session owner.
- **File import** (`POST /emg/import`) replaces the stored raw signal, so it only accepts sessions created with `sourceType=FILE_IMPORT`. Recorded DEVICE / SIMULATION sessions are never overwritten.
- **Risk events**: besides the 120-virtual-second dedupe, no new event or intervention is raised while an intervention from the last 600 virtual seconds (`myoguard.risk.open-intervention-window-virtual-seconds`) is still SUGGESTED / IN_PROGRESS. Users get one pending suggestion at a time.
- **Simulation channels**: the Python simulator emits LEFT/RIGHT. Sessions declaring CH1..CH4 receive LEFT on odd and RIGHT on even channels.
- **Restart recovery**: RUNNING sessions become PAUSED (resume continues virtual time, samples and window numbering). Model evaluations left RUNNING become FAILED with a "trigger again" message.
- **Replays**: STOPPED / FINISHED replay tasks are purged from memory 10 minutes after they end.
- **MaxKB**: default `myoguard.knowledge.maxkb.base-url` is `http://127.0.0.1:8081/api`. MaxKB's own default port 8080 collides with this backend.
