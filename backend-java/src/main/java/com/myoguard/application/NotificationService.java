package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.myoguard.common.PageResult;
import com.myoguard.config.JacksonConfig;
import com.myoguard.entity.NotificationEntity;
import com.myoguard.repository.NotificationRepository;
import com.myoguard.security.UserContext;
import com.myoguard.vo.NotificationVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Map;

/** Per-user inbox: high-risk events, finished sessions. Writes never break the caller. */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {
    public static final String RISK = "RISK";
    public static final String SESSION_FINISHED = "SESSION_FINISHED";

    private final NotificationRepository repository;

    public void notify(Long userId, String type, String level, String title, String message, Long sessionId) {
        if (userId == null) return;
        try {
            NotificationEntity n = new NotificationEntity();
            n.setUserId(userId);
            n.setType(type);
            n.setLevel(level);
            n.setTitle(title);
            n.setMessage(message);
            n.setSessionId(sessionId);
            repository.save(n);
        } catch (Exception e) {
            log.warn("notification not stored (user={}, type={}): {}", userId, type, e.getMessage());
        }
    }

    public PageResult<NotificationVO> list(long page, long pageSize, boolean unreadOnly) {
        Long uid = UserContext.requireUser().userId();
        Page<NotificationEntity> p = repository.lambdaQuery()
                .eq(NotificationEntity::getUserId, uid)
                .isNull(unreadOnly, NotificationEntity::getReadAt)
                .orderByDesc(NotificationEntity::getCreatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(100, Math.max(1, pageSize))));
        return PageResult.of(p, this::toVO);
    }

    public Map<String, Long> unreadCount() {
        Long uid = UserContext.requireUser().userId();
        long n = repository.lambdaQuery().eq(NotificationEntity::getUserId, uid).isNull(NotificationEntity::getReadAt).count();
        return Map.of("unread", n);
    }

    /** {@code id == null} marks everything read. */
    public Map<String, Long> markRead(Long id) {
        Long uid = UserContext.requireUser().userId();
        repository.lambdaUpdate()
                .set(NotificationEntity::getReadAt, LocalDateTime.now(JacksonConfig.ZONE))
                .eq(NotificationEntity::getUserId, uid)
                .eq(id != null, NotificationEntity::getId, id)
                .isNull(NotificationEntity::getReadAt)
                .update();
        return unreadCount();
    }

    private NotificationVO toVO(NotificationEntity n) {
        return NotificationVO.builder()
                .notificationId(String.valueOf(n.getId()))
                .type(n.getType())
                .level(n.getLevel())
                .title(n.getTitle())
                .message(n.getMessage())
                .sessionId(n.getSessionId() == null ? null : String.valueOf(n.getSessionId()))
                .read(n.getReadAt() != null)
                .createdAt(n.getCreatedAt())
                .build();
    }
}
