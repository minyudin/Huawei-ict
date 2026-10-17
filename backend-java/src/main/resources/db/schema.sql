-- MyoGuard schema (idempotent; executed on every startup)

CREATE TABLE IF NOT EXISTS sys_user (
    id              BIGINT       NOT NULL PRIMARY KEY,
    username        VARCHAR(64)  NOT NULL,
    password_hash   VARCHAR(100) NOT NULL,
    nickname        VARCHAR(64),
    email           VARCHAR(128),
    role            VARCHAR(16)  NOT NULL DEFAULT 'USER',
    gender          VARCHAR(16),
    age             INT,
    height_cm       DOUBLE,
    weight_kg       DOUBLE,
    occupation      VARCHAR(64),
    consent_at      DATETIME(3),
    created_at      DATETIME(3),
    updated_at      DATETIME(3),
    UNIQUE KEY uk_user_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_health_profile (
    user_id                      BIGINT NOT NULL PRIMARY KEY,
    average_sitting_minutes      INT,
    exercise_frequency_per_week  INT,
    low_back_discomfort          TINYINT(1) DEFAULT 0,
    remarks                      VARCHAR(512),
    updated_at                   DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS device (
    id                     BIGINT      NOT NULL PRIMARY KEY,
    device_code            VARCHAR(64) NOT NULL,
    name                   VARCHAR(128),
    device_type            VARCHAR(32),
    firmware_version       VARCHAR(32),
    channel_count          INT,
    default_sampling_rate  INT,
    secret_hash            VARCHAR(128),
    bound_user_id          BIGINT,
    status                 VARCHAR(16) DEFAULT 'OFFLINE',
    battery                INT,
    last_seen              DATETIME(3),
    created_by             BIGINT,
    created_at             DATETIME(3),
    updated_at             DATETIME(3),
    UNIQUE KEY uk_device_code (device_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS subject (
    id             BIGINT      NOT NULL PRIMARY KEY,
    subject_code   VARCHAR(64) NOT NULL,
    gender         VARCHAR(16),
    age            INT,
    height_cm      DOUBLE,
    weight_kg      DOUBLE,
    group_name     VARCHAR(64),
    experiment_id  BIGINT,
    remarks        VARCHAR(512),
    created_by     BIGINT,
    created_at     DATETIME(3),
    updated_at     DATETIME(3),
    UNIQUE KEY uk_subject_code (subject_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS emg_session (
    id                           BIGINT      NOT NULL PRIMARY KEY,
    user_id                      BIGINT,
    subject_id                   BIGINT,
    device_id                    BIGINT,
    experiment_id                BIGINT,
    protocol                     VARCHAR(64),
    sampling_rate                INT         NOT NULL,
    channels                     VARCHAR(128) NOT NULL,
    source_type                  VARCHAR(32) NOT NULL,
    remarks                      VARCHAR(512),
    status                       VARCHAR(16) NOT NULL,
    start_time                   DATETIME(3),
    end_time                     DATETIME(3),
    duration_seconds             DOUBLE DEFAULT 0,
    time_scale                   DOUBLE DEFAULT 1,
    planned_duration_seconds     INT,
    sample_count                 BIGINT DEFAULT 0,
    latest_risk_score            DOUBLE,
    latest_risk_level            VARCHAR(16),
    latest_fatigue_probability   DOUBLE,
    storage_type                 VARCHAR(32),
    storage_key                  VARCHAR(256),
    analysis_status              VARCHAR(16),
    summary_json                 MEDIUMTEXT,
    title                        VARCHAR(64),
    pinned                       TINYINT(1) NOT NULL DEFAULT 0,
    archived                     TINYINT(1) NOT NULL DEFAULT 0,
    deleted                      TINYINT(1) NOT NULL DEFAULT 0,
    created_at                   DATETIME(3),
    updated_at                   DATETIME(3),
    KEY idx_session_user (user_id, created_at),
    KEY idx_session_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS analysis_result (
    id                   BIGINT NOT NULL PRIMARY KEY,
    session_id           BIGINT NOT NULL,
    window_index         INT    NOT NULL,
    window_id            VARCHAR(64),
    timestamp_ms         BIGINT,
    window_start_ms      BIGINT,
    window_end_ms        BIGINT,
    elapsed_second       DOUBLE,
    label                VARCHAR(32),
    fatigue_probability  DOUBLE,
    confidence           DOUBLE,
    model_version        VARCHAR(64),
    rms                  DOUBLE,
    mav                  DOUBLE,
    wl                   DOUBLE,
    zc                   DOUBLE,
    mdf                  DOUBLE,
    mnf                  DOUBLE,
    peak_count           DOUBLE,
    multi_peak_ratio     DOUBLE,
    psa5to10             DOUBLE,
    rms_left             DOUBLE,
    rms_right            DOUBLE,
    mdf_left             DOUBLE,
    mdf_right            DOUBLE,
    symmetry_index       DOUBLE,
    correlation          DOUBLE,
    sqi                  DOUBLE,
    low_confidence       TINYINT(1) DEFAULT 0,
    risk_score           DOUBLE,
    risk_level           VARCHAR(16),
    risk_factors_json    TEXT,
    stage                VARCHAR(32),
    latency_ms           DOUBLE,
    created_at           DATETIME(3),
    KEY idx_analysis_session (session_id, window_index),
    KEY idx_analysis_session_elapsed (session_id, elapsed_second)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS signal_quality_record (
    id               BIGINT NOT NULL PRIMARY KEY,
    session_id       BIGINT NOT NULL,
    analysis_id      BIGINT,
    window_index     INT,
    timestamp_ms     BIGINT,
    elapsed_second   DOUBLE,
    sqi              DOUBLE,
    level            VARCHAR(16),
    contact          VARCHAR(16),
    powerline_noise  DOUBLE,
    baseline_drift   DOUBLE,
    saturation       TINYINT(1),
    motion_artifact  TINYINT(1),
    messages_json    TEXT,
    per_channel_json TEXT,
    low_confidence   TINYINT(1) DEFAULT 0,
    created_at       DATETIME(3),
    KEY idx_sqi_session (session_id, window_index)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS risk_event (
    id               BIGINT NOT NULL PRIMARY KEY,
    session_id       BIGINT NOT NULL,
    user_id          BIGINT,
    analysis_id      BIGINT,
    timestamp_ms     BIGINT,
    elapsed_second   DOUBLE,
    risk_score       DOUBLE,
    risk_level       VARCHAR(16),
    code             VARCHAR(64),
    title            VARCHAR(128),
    message          VARCHAR(512),
    factors_json     TEXT,
    intervention_id  BIGINT,
    created_at       DATETIME(3),
    KEY idx_risk_event_session (session_id),
    KEY idx_risk_event_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS intervention (
    id                        BIGINT NOT NULL PRIMARY KEY,
    session_id                BIGINT NOT NULL,
    user_id                   BIGINT,
    risk_event_id             BIGINT,
    type                      VARCHAR(32),
    title                     VARCHAR(128),
    content                   VARCHAR(1024),
    duration_minutes          INT,
    status                    VARCHAR(16),
    source                    VARCHAR(16),
    created_elapsed_second    DOUBLE,
    started_elapsed_second    DOUBLE,
    completed_elapsed_second  DOUBLE,
    started_at                DATETIME(3),
    completed_at              DATETIME(3),
    created_by                BIGINT,
    created_at                DATETIME(3),
    KEY idx_intervention_session (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS personal_baseline (
    id                   BIGINT NOT NULL PRIMARY KEY,
    user_id              BIGINT NOT NULL,
    version              INT    NOT NULL,
    strategy             VARCHAR(64),
    session_ids          VARCHAR(1024),
    rms                  DOUBLE,
    mdf                  DOUBLE,
    multi_peak_ratio     DOUBLE,
    symmetry_index       DOUBLE,
    fatigue_probability  DOUBLE,
    window_count         INT,
    created_at           DATETIME(3),
    KEY idx_baseline_user (user_id, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS experiment (
    id               BIGINT NOT NULL PRIMARY KEY,
    name             VARCHAR(128) NOT NULL,
    protocol         VARCHAR(64),
    description      VARCHAR(1024),
    dataset_version  VARCHAR(64),
    created_by       BIGINT,
    deleted          TINYINT(1) NOT NULL DEFAULT 0,
    created_at       DATETIME(3),
    updated_at       DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS model_registry (
    id                   BIGINT NOT NULL PRIMARY KEY,
    version              VARCHAR(64) NOT NULL,
    name                 VARCHAR(128),
    framework            VARCHAR(32),
    architecture         VARCHAR(64),
    task                 VARCHAR(64),
    model_path           VARCHAR(256),
    dataset_version      VARCHAR(64),
    data_source          VARCHAR(32),
    metrics_json         TEXT,
    trained_at           VARCHAR(64),
    production           TINYINT(1) NOT NULL DEFAULT 0,
    previous_model_id    BIGINT,
    production_since     DATETIME(3),
    status               VARCHAR(16),
    source               VARCHAR(16),
    evaluation_status    VARCHAR(16),
    evaluation_json      MEDIUMTEXT,
    evaluation_error     VARCHAR(512),
    evaluated_at         DATETIME(3),
    created_at           DATETIME(3),
    updated_at           DATETIME(3),
    UNIQUE KEY uk_model_version (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dataset_meta (
    id                         BIGINT NOT NULL PRIMARY KEY,
    dataset_version            VARCHAR(64) NOT NULL,
    name                       VARCHAR(128),
    path                       VARCHAR(256),
    windows                    INT,
    label_distribution_json    TEXT,
    subjects                   INT,
    data_source                VARCHAR(32),
    description                VARCHAR(1024),
    source                     VARCHAR(16),
    created_at                 DATETIME(3),
    updated_at                 DATETIME(3),
    UNIQUE KEY uk_dataset_version (dataset_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_conversation (
    id          BIGINT NOT NULL PRIMARY KEY,
    user_id     BIGINT NOT NULL,
    title       VARCHAR(128),
    session_id  BIGINT,
    deleted     TINYINT(1) NOT NULL DEFAULT 0,
    created_at  DATETIME(3),
    updated_at  DATETIME(3),
    KEY idx_conv_user (user_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_message (
    id               BIGINT NOT NULL PRIMARY KEY,
    conversation_id  BIGINT NOT NULL,
    role             VARCHAR(16) NOT NULL,
    content          MEDIUMTEXT,
    sources_json     MEDIUMTEXT,
    generated_by     VARCHAR(32),
    created_at       DATETIME(3),
    KEY idx_msg_conv (conversation_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS session_report (
    id            BIGINT NOT NULL PRIMARY KEY,
    session_id    BIGINT NOT NULL,
    report_type   VARCHAR(32) NOT NULL,
    content       MEDIUMTEXT,
    generated_by  VARCHAR(32),
    created_by    BIGINT,
    created_at    DATETIME(3),
    KEY idx_report_session (session_id, report_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification (
    id          BIGINT NOT NULL PRIMARY KEY,
    user_id     BIGINT NOT NULL,
    type        VARCHAR(32) NOT NULL,
    level       VARCHAR(16),
    title       VARCHAR(128),
    message     VARCHAR(512),
    session_id  BIGINT,
    read_at     DATETIME(3),
    repeat_count INT NOT NULL DEFAULT 1,
    updated_at  DATETIME(3),
    created_at  DATETIME(3),
    KEY idx_notification_user (user_id, read_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_log (
    id              BIGINT NOT NULL PRIMARY KEY,
    actor_id        BIGINT,
    actor_name      VARCHAR(64),
    actor_role      VARCHAR(16),
    action          VARCHAR(32) NOT NULL,
    target_type     VARCHAR(32),
    target_id       BIGINT,
    target_user_id  BIGINT,
    created_at      DATETIME(3),
    KEY idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
