package com.myoguard.security;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.infrastructure.redis.TokenBlacklistService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.regex.Pattern;

/**
 * JWT authentication for /api/v1/**. Device endpoints (heartbeat, emg chunks) additionally accept
 * the X-Device-Secret header; the secret itself is verified by the service that knows the device.
 */
@Component
@RequiredArgsConstructor
public class AuthInterceptor implements HandlerInterceptor {
    public static final String DEVICE_SECRET_HEADER = "X-Device-Secret";
    private static final Pattern DEVICE_PATHS = Pattern.compile("^/api/v1/(emg/chunks|devices/[^/]+/heartbeat)/?$");

    private final JwtService jwtService;
    private final TokenBlacklistService blacklist;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String auth = request.getHeader("Authorization");
        String path = request.getRequestURI();
        if (auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7)) {
            String token = auth.substring(7).trim();
            CurrentUser user = jwtService.parse(token);
            if (blacklist.isBlacklisted(user.tokenId())) {
                throw new BizException(ErrorCode.UNAUTHORIZED, "token has been logged out");
            }
            UserContext.set(user);
            return true;
        }
        String secret = request.getHeader(DEVICE_SECRET_HEADER);
        if (secret != null && !secret.isBlank() && DEVICE_PATHS.matcher(path).matches()) {
            UserContext.set(CurrentUser.device(secret.trim()));
            return true;
        }
        throw new BizException(ErrorCode.UNAUTHORIZED, "missing Authorization: Bearer <token>");
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        UserContext.clear();
    }
}
