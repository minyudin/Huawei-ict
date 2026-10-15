package com.myoguard.security;

import com.myoguard.domain.enums.Role;

/**
 * Authenticated principal. For device-secret authentication {@code device} is true and
 * {@code deviceSecret} carries the raw header value (verified later by the device-aware service).
 */
public record CurrentUser(Long userId, String username, Role role, String tokenId, long tokenExpiresAtMs,
                          boolean device, String deviceSecret) {

    public static CurrentUser user(Long userId, String username, Role role, String jti, long exp) {
        return new CurrentUser(userId, username, role, jti, exp, false, null);
    }

    public static CurrentUser device(String secret) {
        return new CurrentUser(null, null, null, null, 0, true, secret);
    }

    public boolean isPrivileged() {
        return !device && (role == Role.ADMIN || role == Role.RESEARCHER);
    }

    public boolean isAdmin() {
        return !device && role == Role.ADMIN;
    }
}
