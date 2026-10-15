package com.myoguard.infrastructure.websocket;

import com.myoguard.security.CurrentUser;

import java.util.Map;

/** Implemented by the application layer: decides who may subscribe to a session stream. */
public interface WsSubscriptionAuthorizer {
    /** @throws com.myoguard.common.BizException when the session does not exist or access is denied */
    void checkSubscribe(CurrentUser user, Long sessionId);

    /** Status snapshot sent as SESSION_STATUS right after the connection is established. */
    Map<String, Object> initialStatus(Long sessionId);
}
