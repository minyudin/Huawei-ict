package com.myoguard.application.support;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.SessionRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Role rules: USER sees own data; RESEARCHER / ADMIN see everything and may use research endpoints. */
@Component
@RequiredArgsConstructor
public class AccessGuard {
    private final SessionRepository sessionRepository;

    public CurrentUser user() {
        return UserContext.requireUser();
    }

    public SessionEntity requireSession(Long sessionId) {
        if (sessionId == null) {
            throw new BizException(ErrorCode.INVALID_PARAM, "sessionId is required");
        }
        SessionEntity s = sessionRepository.getById(sessionId);
        if (s == null) {
            throw new BizException(ErrorCode.SESSION_NOT_FOUND, "session " + sessionId + " not found");
        }
        return s;
    }

    /** Loads the session and checks the current user may access it. */
    public SessionEntity session(Long sessionId) {
        SessionEntity s = requireSession(sessionId);
        checkSession(user(), s);
        return s;
    }

    public void checkSession(CurrentUser u, SessionEntity s) {
        if (!u.isPrivileged() && (s.getUserId() == null || !s.getUserId().equals(u.userId()))) {
            throw new BizException(ErrorCode.FORBIDDEN, "no access to session " + s.getId());
        }
    }

    public void checkUser(Long userId) {
        CurrentUser u = user();
        if (!u.isPrivileged() && !u.userId().equals(userId)) {
            throw new BizException(ErrorCode.FORBIDDEN, "no access to user " + userId);
        }
    }

    /** USER: own id regardless of requested; privileged: requested (may be null = all). */
    public Long scopeUser(Long requested) {
        CurrentUser u = user();
        return u.isPrivileged() ? requested : u.userId();
    }

    public CurrentUser requirePrivileged() {
        CurrentUser u = user();
        if (!u.isPrivileged()) {
            throw new BizException(ErrorCode.FORBIDDEN, "RESEARCHER or ADMIN role required");
        }
        return u;
    }

    public CurrentUser requireAdmin() {
        CurrentUser u = user();
        if (!u.isAdmin()) {
            throw new BizException(ErrorCode.FORBIDDEN, "ADMIN role required");
        }
        return u;
    }
}
