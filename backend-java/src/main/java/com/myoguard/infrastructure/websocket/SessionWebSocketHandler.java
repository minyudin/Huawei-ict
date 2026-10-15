package com.myoguard.infrastructure.websocket;

import com.myoguard.common.BizException;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.JwtService;
import com.myoguard.infrastructure.redis.TokenBlacklistService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Map;

/**
 * Plain WebSocket endpoint /ws/session/{sessionId}?token=JWT. The handshake validates the token and
 * session access; server pushes JSON messages (contract section 22). Clients may send "PING".
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionWebSocketHandler extends TextWebSocketHandler implements HandshakeInterceptor {
    private static final String ATTR_SESSION = "myoguard.sessionId";
    private static final String ATTR_WRAPPED = "myoguard.wrapped";

    private final JwtService jwtService;
    private final TokenBlacklistService blacklist;
    private final WsSubscriptionAuthorizer authorizer;
    private final WebSocketRealtimePublisher publisher;

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler wsHandler,
                                   Map<String, Object> attributes) {
        try {
            var uri = request.getURI();
            String path = uri.getPath();
            String idPart = path.substring(path.lastIndexOf('/') + 1);
            Long sessionId = Long.valueOf(idPart);
            String token = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("token");
            if (token == null) {
                String auth = request.getHeaders().getFirst("Authorization");
                if (auth != null && auth.startsWith("Bearer ")) {
                    token = auth.substring(7);
                }
            }
            if (token == null || token.isBlank()) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            CurrentUser user = jwtService.parse(token);
            if (blacklist.isBlacklisted(user.tokenId())) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            authorizer.checkSubscribe(user, sessionId);
            attributes.put(ATTR_SESSION, sessionId);
            return true;
        } catch (BizException e) {
            response.setStatusCode(e.getErrorCode().getHttpStatus());
            return false;
        } catch (Exception e) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
            return false;
        }
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler wsHandler, Exception exception) {
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        Long sessionId = (Long) session.getAttributes().get(ATTR_SESSION);
        WebSocketSession wrapped = publisher.register(sessionId, session);
        session.getAttributes().put(ATTR_WRAPPED, wrapped);
        try {
            publisher.sendTo(wrapped, RealtimePublisher.SESSION_STATUS, sessionId, authorizer.initialStatus(sessionId));
        } catch (Exception e) {
            log.debug("initial status failed: {}", e.getMessage());
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String payload = message.getPayload();
        if (payload != null && payload.toUpperCase().contains("PING")) {
            Long sessionId = (Long) session.getAttributes().get(ATTR_SESSION);
            WebSocketSession wrapped = (WebSocketSession) session.getAttributes().getOrDefault(ATTR_WRAPPED, session);
            publisher.sendTo(wrapped, "PONG", sessionId, Map.of());
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("WS transport error: {}", exception.getMessage());
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Long sessionId = (Long) session.getAttributes().get(ATTR_SESSION);
        if (sessionId != null) {
            publisher.unregister(sessionId, session);
        }
    }
}
