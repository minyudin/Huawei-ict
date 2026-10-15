package com.myoguard.infrastructure.websocket;

import com.myoguard.common.JsonCodec;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** WebSocket fan-out: sessionId -> connected sockets. */
@Slf4j
@Component
public class WebSocketRealtimePublisher implements RealtimePublisher {
    /** Envelope per contract 22.2; primitive long keeps the timestamp numeric. */
    public record WsEnvelope(String type, String sessionId, long timestamp, Object data) {
    }

    private final Map<Long, Set<WebSocketSession>> subscribers = new ConcurrentHashMap<>();
    private final JsonCodec json;

    public WebSocketRealtimePublisher(JsonCodec json) {
        this.json = json;
    }

    WebSocketSession register(Long sessionId, WebSocketSession raw) {
        WebSocketSession s = new ConcurrentWebSocketSessionDecorator(raw, 5000, 1024 * 1024,
                ConcurrentWebSocketSessionDecorator.OverflowStrategy.DROP);
        subscribers.computeIfAbsent(sessionId, k -> ConcurrentHashMap.newKeySet()).add(s);
        return s;
    }

    void unregister(Long sessionId, WebSocketSession raw) {
        Set<WebSocketSession> set = subscribers.get(sessionId);
        if (set != null) {
            set.removeIf(s -> s.getId().equals(raw.getId()));
            if (set.isEmpty()) {
                subscribers.remove(sessionId, set);
            }
        }
    }

    public int connectionCount() {
        return subscribers.values().stream().mapToInt(Set::size).sum();
    }

    @Override
    public boolean hasSubscribers(Long sessionId) {
        Set<WebSocketSession> set = subscribers.get(sessionId);
        return set != null && !set.isEmpty();
    }

    @Override
    public void publish(String type, Long sessionId, long timestamp, Object data) {
        Set<WebSocketSession> set = subscribers.get(sessionId);
        if (set == null || set.isEmpty()) {
            return;
        }
        TextMessage text = new TextMessage(json.toJson(new WsEnvelope(type, String.valueOf(sessionId), timestamp, data)));
        for (WebSocketSession s : set) {
            sendSafely(s, text);
        }
    }

    void sendTo(WebSocketSession s, String type, Long sessionId, Object data) {
        sendSafely(s, new TextMessage(json.toJson(new WsEnvelope(type, String.valueOf(sessionId), System.currentTimeMillis(), data))));
    }

    private void sendSafely(WebSocketSession s, TextMessage text) {
        if (!s.isOpen()) {
            return;
        }
        try {
            s.sendMessage(text);
        } catch (Exception e) {
            log.debug("WS send failed for {}: {}", s.getId(), e.getMessage());
        }
    }
}
