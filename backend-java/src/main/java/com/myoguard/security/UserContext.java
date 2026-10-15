package com.myoguard.security;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;

/** Request-scoped holder for the authenticated principal (set by {@link AuthInterceptor}). */
public final class UserContext {
    private static final ThreadLocal<CurrentUser> HOLDER = new ThreadLocal<>();

    private UserContext() {
    }

    public static void set(CurrentUser user) {
        HOLDER.set(user);
    }

    public static void clear() {
        HOLDER.remove();
    }

    public static CurrentUser getOrNull() {
        return HOLDER.get();
    }

    public static CurrentUser require() {
        CurrentUser u = HOLDER.get();
        if (u == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED, "authentication required");
        }
        return u;
    }

    /** Requires a JWT user (device secrets are not accepted). */
    public static CurrentUser requireUser() {
        CurrentUser u = require();
        if (u.device()) {
            throw new BizException(ErrorCode.UNAUTHORIZED, "user token required");
        }
        return u;
    }
}
