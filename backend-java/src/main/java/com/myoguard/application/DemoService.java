package com.myoguard.application;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.JacksonConfig;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.enums.SimulationProfile;
import com.myoguard.domain.enums.SourceType;
import com.myoguard.dto.CreateSessionRequest;
import com.myoguard.dto.SimulationRequest;
import com.myoguard.entity.NotificationEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.entity.UserEntity;
import com.myoguard.repository.NotificationRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ADMIN: brings a demo account back to a presentable state. Finishes its open sessions through the normal
 * finish flow, marks unread notifications read, optionally clears consent and starts a fresh 1-hour
 * simulation. History, reports and risk events are kept.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DemoService {
    private final AccessGuard guard;
    private final UserRepository userRepository;
    private final SessionRepository sessionRepository;
    private final NotificationRepository notificationRepository;
    private final SessionService sessionService;

    public Map<String, Object> reset(String username, boolean startSimulation, boolean resetConsent) {
        CurrentUser admin = guard.requireAdmin();
        String name = username == null || username.isBlank() ? "demo" : username.trim();
        UserEntity u = userRepository.lambdaQuery().eq(UserEntity::getUsername, name).one();
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "用户 " + name + " 不存在");
        }

        List<String> finished = new ArrayList<>();
        List<SessionEntity> open = sessionRepository.lambdaQuery()
                .eq(SessionEntity::getUserId, u.getId())
                .in(SessionEntity::getStatus, SessionStatus.RUNNING.name(), SessionStatus.PAUSED.name())
                .list();
        for (SessionEntity s : open) {
            try {
                sessionService.finish(s.getId());
                finished.add(String.valueOf(s.getId()));
            } catch (BizException e) {
                log.warn("demo reset: could not finish session {}: {}", s.getId(), e.getMessage());
            }
        }

        long unread = notificationRepository.lambdaQuery()
                .eq(NotificationEntity::getUserId, u.getId())
                .isNull(NotificationEntity::getReadAt)
                .count();
        if (unread > 0) {
            notificationRepository.lambdaUpdate()
                    .eq(NotificationEntity::getUserId, u.getId())
                    .isNull(NotificationEntity::getReadAt)
                    .set(NotificationEntity::getReadAt, LocalDateTime.now(JacksonConfig.ZONE))
                    .update();
        }

        if (resetConsent) {
            userRepository.lambdaUpdate().eq(UserEntity::getId, u.getId()).set(UserEntity::getConsentAt, null).update();
        }

        String newSessionId = null;
        if (startSimulation) {
            Map<String, Object> created = sessionService.create(CreateSessionRequest.builder()
                    .userId(u.getId())
                    .protocol(SimulationProfile.PROLONGED_SITTING.name())
                    .samplingRate(1000)
                    .channels(SessionService.PATCH_CHANNELS)
                    .sourceType(SourceType.SIMULATION.name())
                    .remarks("演示仿真")
                    .plannedDurationSeconds(3600)
                    .build());
            Long id = (Long) created.get("sessionId");
            sessionService.start(id);
            sessionService.startSimulation(id, SimulationRequest.builder()
                    .profile(SimulationProfile.PROLONGED_SITTING.name()).timeScale(20.0).startSecond(0.0).seed(42).build());
            newSessionId = String.valueOf(id);
        }
        guard.audit(admin, "DEMO_RESET", "USER", u.getId());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("username", u.getUsername());
        out.put("finishedSessions", finished);
        out.put("clearedNotifications", unread);
        out.put("consentReset", resetConsent);
        out.put("newSessionId", newSessionId);
        return out;
    }
}
