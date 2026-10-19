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
            LocalDateTime now = LocalDateTime.now(JacksonConfig.ZONE);
            if (RISK.equals(type) && sessionId != null) {
                NotificationEntity open = repository.lambdaQuery()
                        .eq(NotificationEntity::getUserId, userId)
                        .eq(NotificationEntity::getType, RISK)
                        .eq(NotificationEntity::getSessionId, sessionId)
                        .isNull(NotificationEntity::getReadAt)
                        .orderByDesc(NotificationEntity::getCreatedAt)
                        .last("LIMIT 1")
                        .one();
                if (open != null) {
                    int count = (open.getRepeatCount() == null ? 1 : open.getRepeatCount()) + 1;
                    open.setRepeatCount(count);
                    open.setLevel(level);
                    open.setTitle("风险持续偏高，已提醒 " + count + " 次");
                    open.setMessage(message);
                    open.setUpdatedAt(now);
                    repository.updateById(open);
                    return;
                }
            }
            NotificationEntity n = new NotificationEntity();
            n.setRepeatCount(1);
            n.setUpdatedAt(now);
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

    /** A finished session's risk alerts are history: mark them read so the bell only shows the finish notice. */
    public void markSessionRead(Long userId, Long sessionId) {
        if (userId == null || sessionId == null) return;
        try {
            repository.lambdaUpdate()
                    .eq(NotificationEntity::getUserId, userId)
                    .eq(NotificationEntity::getSessionId, sessionId)
                    .eq(NotificationEntity::getType, RISK)
                    .isNull(NotificationEntity::getReadAt)
                    .set(NotificationEntity::getReadAt, LocalDateTime.now(JacksonConfig.ZONE))
                    .update();
        } catch (Exception e) {
            log.warn("notifications not auto-read (user={}, session={}): {}", userId, sessionId, e.getMessage());
        }
    }

    public PageResult<NotificationVO> list(long page, long pageSize, boolean unreadOnly) {
        Long uid = UserContext.requireUser().userId();
        Page<NotificationEntity> p = repository.lambdaQuery()
                .eq(NotificationEntity::getUserId, uid)
                .isNull(unreadOnly, NotificationEntity::getReadAt)
                .orderByDesc(NotificationEntity::getUpdatedAt)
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
                .repeatCount(n.getRepeatCount() == null ? 1 : n.getRepeatCount())
                .updatedAt(n.getUpdatedAt() == null ? n.getCreatedAt() : n.getUpdatedAt())
                .createdAt(n.getCreatedAt())
                .build();
    }
}
