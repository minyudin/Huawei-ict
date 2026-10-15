package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.entity.SessionEntity;
import com.myoguard.infrastructure.websocket.WsSubscriptionAuthorizer;
import com.myoguard.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
@RequiredArgsConstructor
public class SessionSubscriptionAuthorizer implements WsSubscriptionAuthorizer {
    private final AccessGuard guard;
    private final SessionRuntimeRegistry registry;

    @Override
    public void checkSubscribe(CurrentUser user, Long sessionId) {
        SessionEntity s = guard.requireSession(sessionId);
        guard.checkSession(user, s);
    }

    @Override
    public Map<String, Object> initialStatus(Long sessionId) {
        SessionEntity s = guard.requireSession(sessionId);
        SessionRuntime rt = registry.get(sessionId);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", rt != null ? rt.getStatus().name() : s.getStatus());
        m.put("elapsedSeconds", rt != null ? Math.round(rt.elapsedSeconds() * 10) / 10.0 : s.getDurationSeconds());
        m.put("simulationRunning", rt != null && rt.isSimulationRunning());
        m.put("samplingRate", s.getSamplingRate());
        m.put("connected", true);
        return m;
    }
}
