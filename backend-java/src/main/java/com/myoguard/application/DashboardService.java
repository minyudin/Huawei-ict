package com.myoguard.application;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.config.JacksonConfig;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.RiskEventEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.RiskEventRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Dashboard summary (21.3). USER: own data; RESEARCHER / ADMIN: global. */
@Service
@RequiredArgsConstructor
public class DashboardService {
    private final AccessGuard guard;
    private final SessionRepository sessionRepository;
    private final DeviceRepository deviceRepository;
    private final RiskEventRepository riskEventRepository;
    private final DeviceService deviceService;
    private final ModelService modelService;
    private final SystemService systemService;
    private final SessionService sessionService;

    public Map<String, Object> summary() {
        CurrentUser u = guard.user();
        Long uid = u.isPrivileged() ? null : u.userId();
        LocalDateTime today = LocalDate.now(JacksonConfig.ZONE).atStartOfDay();

        List<Long> deviceIds = deviceRepository.lambdaQuery()
                .and(uid != null, w -> w.eq(DeviceEntity::getBoundUserId, uid).or().isNull(DeviceEntity::getBoundUserId))
                .list().stream().map(DeviceEntity::getId).toList();
        long running = sessionRepository.lambdaQuery().eq(uid != null, SessionEntity::getUserId, uid)
                .eq(SessionEntity::getStatus, "RUNNING").count();
        long todaySessions = sessionRepository.lambdaQuery().eq(uid != null, SessionEntity::getUserId, uid)
                .ge(SessionEntity::getCreatedAt, today).count();
        long todayEvents = riskEventRepository.lambdaQuery().eq(uid != null, RiskEventEntity::getUserId, uid)
                .ge(RiskEventEntity::getCreatedAt, today).count();
        SessionEntity latest = sessionRepository.lambdaQuery().eq(uid != null, SessionEntity::getUserId, uid)
                .orderByDesc(SessionEntity::getCreatedAt).last("LIMIT 1").one();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("onlineDevices", deviceService.countOnline(deviceIds));
        out.put("runningSessions", running);
        out.put("todaySessions", todaySessions);
        out.put("todayHighRiskEvents", todayEvents);
        if (latest != null) {
            Map<String, Object> ls = new LinkedHashMap<>();
            ls.put("sessionId", latest.getId());
            ls.put("status", latest.getStatus());
            ls.put("sourceType", latest.getSourceType());
            ls.put("riskScore", latest.getLatestRiskScore());
            ls.put("riskLevel", latest.getLatestRiskLevel());
            ls.put("fatigueProbability", latest.getLatestFatigueProbability());
            ls.put("durationSeconds", sessionService.currentElapsed(latest));
            out.put("latestSession", ls);
        } else {
            out.put("latestSession", null);
        }
        out.put("productionModel", modelService.productionVersion());
        Map<String, Object> health = systemService.health();
        Map<String, Object> services = new LinkedHashMap<>();
        for (String k : List.of("mysql", "redis", "pythonAi", "knowledge")) {
            services.put(k, health.get(k));
        }
        out.put("services", services);
        return out;
    }
}
