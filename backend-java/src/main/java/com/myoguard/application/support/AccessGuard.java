package com.myoguard.application.support;

import com.baomidou.mybatisplus.extension.conditions.query.LambdaQueryChainWrapper;
import com.myoguard.application.AuditService;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.entity.ExperimentEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.SubjectEntity;
import com.myoguard.repository.ExperimentRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.SubjectRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.stream.Collectors;

/**
 * Role rules.
 * <ul>
 *   <li>USER: own data only.</li>
 *   <li>RESEARCHER: own data plus the research scope — sessions of experiments they created, or of subjects they
 *       created / that belong to those experiments — and the users behind those sessions.</li>
 *   <li>ADMIN: everything.</li>
 * </ul>
 * Reaching someone else's data through a role is written to the audit log.
 */
@Component
@RequiredArgsConstructor
public class AccessGuard {
    private final SessionRepository sessionRepository;
    private final ExperimentRepository experimentRepository;
    private final SubjectRepository subjectRepository;
    private final AuditService audit;

    /** Experiments a researcher runs and the subjects in them. */
    public record ResearchScope(Set<Long> experimentIds, Set<Long> subjectIds) {
        public boolean covers(SessionEntity s) {
            return (s.getExperimentId() != null && experimentIds.contains(s.getExperimentId()))
                    || (s.getSubjectId() != null && subjectIds.contains(s.getSubjectId()));
        }
    }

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
        if (s.getUserId() != null && s.getUserId().equals(u.userId())) return;
        if (u.isAdmin() || (isResearcher(u) && scope(u).covers(s))) {
            audit.view(u, "SESSION", s.getId(), s.getUserId());
            return;
        }
        throw new BizException(ErrorCode.FORBIDDEN, "no access to session " + s.getId());
    }

    public void checkUser(Long userId) {
        CurrentUser u = user();
        if (u.userId().equals(userId)) return;
        if (u.isAdmin() || (isResearcher(u) && researcherSeesUser(u, userId))) {
            audit.view(u, "USER", userId, userId);
            return;
        }
        throw new BizException(ErrorCode.FORBIDDEN, "no access to user " + userId);
    }

    /** USER: own id regardless of requested; RESEARCHER / ADMIN: requested (may be null = all, narrowed by {@link #restrictSessions}). */
    public Long scopeUser(Long requested) {
        CurrentUser u = user();
        return u.isPrivileged() ? requested : u.userId();
    }

    /** Narrows a session query to what a researcher may see: own sessions plus the research scope. */
    public void restrictSessions(LambdaQueryChainWrapper<SessionEntity> q, CurrentUser u) {
        if (!isResearcher(u)) return;
        ResearchScope sc = scope(u);
        q.and(w -> {
            w.eq(SessionEntity::getUserId, u.userId());
            if (!sc.experimentIds().isEmpty()) w.or().in(SessionEntity::getExperimentId, sc.experimentIds());
            if (!sc.subjectIds().isEmpty()) w.or().in(SessionEntity::getSubjectId, sc.subjectIds());
        });
    }

    public ResearchScope scope(CurrentUser u) {
        Set<Long> exps = experimentRepository.lambdaQuery().eq(ExperimentEntity::getCreatedBy, u.userId()).list()
                .stream().map(ExperimentEntity::getId).collect(Collectors.toSet());
        LambdaQueryChainWrapper<SubjectEntity> q = subjectRepository.lambdaQuery().eq(SubjectEntity::getCreatedBy, u.userId());
        if (!exps.isEmpty()) q.or().in(SubjectEntity::getExperimentId, exps);
        Set<Long> subs = q.list().stream().map(SubjectEntity::getId).collect(Collectors.toSet());
        return new ResearchScope(exps, subs);
    }

    public void checkExperiment(ExperimentEntity e) {
        CurrentUser u = user();
        if (u.isAdmin() || (isResearcher(u) && u.userId().equals(e.getCreatedBy()))) return;
        throw new BizException(ErrorCode.FORBIDDEN, "experiment " + e.getId() + " belongs to another researcher");
    }

    public void checkSubject(SubjectEntity s) {
        CurrentUser u = user();
        if (u.isAdmin()) return;
        if (isResearcher(u) && (u.userId().equals(s.getCreatedBy())
                || (s.getExperimentId() != null && scope(u).experimentIds().contains(s.getExperimentId())))) return;
        throw new BizException(ErrorCode.FORBIDDEN, "subject " + s.getId() + " belongs to another researcher");
    }

    /** A researcher may only create sessions for other users inside their own experiments / subjects. */
    public void checkResearchTarget(CurrentUser u, Long experimentId, Long subjectId) {
        if (u.isAdmin()) return;
        ResearchScope sc = scope(u);
        if ((experimentId != null && sc.experimentIds().contains(experimentId)) || (subjectId != null && sc.subjectIds().contains(subjectId))) return;
        throw new BizException(ErrorCode.FORBIDDEN, "researchers can only create sessions for subjects of their own experiments");
    }

    public void checkOwnExperiment(CurrentUser u, Long experimentId) {
        if (experimentId == null || u.isAdmin()) return;
        if (!scope(u).experimentIds().contains(experimentId)) {
            throw new BizException(ErrorCode.FORBIDDEN, "experiment " + experimentId + " belongs to another researcher");
        }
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

    public void audit(CurrentUser u, String action, String targetType, Long targetId) {
        audit.record(u, action, targetType, targetId, null);
    }

    private boolean researcherSeesUser(CurrentUser u, Long userId) {
        LambdaQueryChainWrapper<SessionEntity> q = sessionRepository.lambdaQuery().eq(SessionEntity::getUserId, userId);
        restrictSessions(q, u);
        return q.count() > 0;
    }

    private static boolean isResearcher(CurrentUser u) {
        return u.isPrivileged() && !u.isAdmin();
    }
}
