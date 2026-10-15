package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.PageResult;
import com.myoguard.entity.AuditLogEntity;
import com.myoguard.repository.AuditLogRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.UserContext;
import com.myoguard.vo.AuditLogVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Audit trail of role-based access to other people's data. Views are de-duplicated per actor and target for
 * {@link #VIEW_DEDUP_MS} so polling pages do not flood the log; changes are always written. Never breaks the caller.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AuditService {
    public static final String VIEW = "VIEW";
    private static final long VIEW_DEDUP_MS = 10 * 60_000L;

    private final AuditLogRepository repository;
    private final Map<String, Long> lastView = new ConcurrentHashMap<>();

    public void view(CurrentUser u, String targetType, Long targetId, Long targetUserId) {
        String key = u.userId() + "|" + targetType + "|" + targetId;
        long now = System.currentTimeMillis();
        Long prev = lastView.get(key);
        if (prev != null && now - prev < VIEW_DEDUP_MS) return;
        lastView.put(key, now);
        if (lastView.size() > 50_000) lastView.clear();
        record(u, VIEW, targetType, targetId, targetUserId);
    }

    public void record(CurrentUser u, String action, String targetType, Long targetId, Long targetUserId) {
        if (u == null || u.device()) return;
        try {
            AuditLogEntity a = new AuditLogEntity();
            a.setActorId(u.userId());
            a.setActorName(u.username());
            a.setActorRole(u.role() == null ? null : u.role().name());
            a.setAction(action);
            a.setTargetType(targetType);
            a.setTargetId(targetId);
            a.setTargetUserId(targetUserId);
            repository.save(a);
        } catch (Exception e) {
            log.warn("audit not stored ({} {} {}): {}", action, targetType, targetId, e.getMessage());
        }
    }

    public PageResult<AuditLogVO> list(long page, long pageSize) {
        if (!UserContext.requireUser().isAdmin()) {
            throw new BizException(ErrorCode.FORBIDDEN, "ADMIN role required");
        }
        Page<AuditLogEntity> p = repository.lambdaQuery().orderByDesc(AuditLogEntity::getCreatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, a -> AuditLogVO.builder()
                .auditId(String.valueOf(a.getId()))
                .actorId(String.valueOf(a.getActorId()))
                .actorName(a.getActorName())
                .actorRole(a.getActorRole())
                .action(a.getAction())
                .targetType(a.getTargetType())
                .targetId(a.getTargetId() == null ? null : String.valueOf(a.getTargetId()))
                .targetUserId(a.getTargetUserId() == null ? null : String.valueOf(a.getTargetUserId()))
                .createdAt(a.getCreatedAt())
                .build());
    }
}
