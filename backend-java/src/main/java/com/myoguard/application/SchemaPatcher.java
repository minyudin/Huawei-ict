package com.myoguard.application;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Adds columns introduced after a database was first created. schema.sql only runs CREATE TABLE IF NOT EXISTS
 * and MySQL 8 has no ADD COLUMN IF NOT EXISTS, so existing tables are patched here, idempotently.
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
@RequiredArgsConstructor
public class SchemaPatcher implements ApplicationRunner {
    private static final String[][] COLUMNS = {
            {"emg_session", "title", "VARCHAR(64)"},
            {"emg_session", "planned_duration_seconds", "INT"},
            {"emg_session", "pinned", "TINYINT(1) NOT NULL DEFAULT 0"},
            {"emg_session", "archived", "TINYINT(1) NOT NULL DEFAULT 0"},
            {"sys_user", "consent_at", "DATETIME(3)"},
            {"notification", "repeat_count", "INT NOT NULL DEFAULT 1"},
            {"notification", "updated_at", "DATETIME(3)"}
    };

    private final JdbcTemplate jdbc;

    @Override
    public void run(ApplicationArguments args) {
        for (String[] c : COLUMNS) {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
                    Integer.class, c[0], c[1]);
            if (n != null && n == 0) {
                jdbc.execute("ALTER TABLE " + c[0] + " ADD COLUMN " + c[1] + " " + c[2]);
                log.info("schema patch: added {}.{}", c[0], c[1]);
            }
        }
    }
}
