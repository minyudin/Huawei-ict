package com.myoguard.infrastructure.probe;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** MySQL liveness probe. */
@Component
@RequiredArgsConstructor
public class DatabaseProbe {
    private final JdbcTemplate jdbc;

    public boolean isUp() {
        try {
            Integer one = jdbc.queryForObject("SELECT 1", Integer.class);
            return one != null && one == 1;
        } catch (Exception e) {
            return false;
        }
    }
}
