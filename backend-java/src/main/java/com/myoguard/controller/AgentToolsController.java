package com.myoguard.controller;

import com.myoguard.application.agent.HealthAgentTools;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.Role;
import com.myoguard.entity.UserEntity;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Health tools for a Huawei Cloud AgentArts agent (OpenAPI description: deploy/agentarts/myoguard-agent-tools.openapi.yaml).
 * Authenticated by the shared secret in X-Agent-Token ({@code myoguard.agent.tools-token}; blank disables the API), not by
 * a user JWT. Each call runs as the user named by {@code username}, so it only sees that user's data. Read-only.
 */
@RestController
@RequestMapping("/api/v1/agent-tools")
@RequiredArgsConstructor
public class AgentToolsController {
    public static final String TOKEN_HEADER = "X-Agent-Token";

    private final HealthAgentTools tools;
    private final UserRepository userRepository;
    private final MyoGuardProperties props;

    public record ToolCall(String username, Long sessionId) {
    }

    /** The tools and what they return. */
    @GetMapping
    public ApiResponse<List<Map<String, Object>>> list(@RequestHeader(value = TOKEN_HEADER, required = false) String token) {
        authorize(token);
        return ApiResponse.ok(HealthAgentTools.TOOLS.stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", t.name());
            m.put("title", t.title());
            m.put("description", t.description());
            m.put("needsSessionId", t.needsSession());
            return m;
        }).toList());
    }

    @GetMapping("/{tool}")
    public ApiResponse<Map<String, Object>> get(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                @PathVariable String tool, @RequestParam String username,
                                                @RequestParam(required = false) Long sessionId) {
        return ApiResponse.ok(call(token, tool, username, sessionId));
    }

    @PostMapping("/{tool}")
    public ApiResponse<Map<String, Object>> post(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                 @PathVariable String tool, @RequestBody ToolCall body) {
        return ApiResponse.ok(call(token, tool, body == null ? null : body.username(), body == null ? null : body.sessionId()));
    }

    private Map<String, Object> call(String token, String tool, String username, Long sessionId) {
        authorize(token);
        if (username == null || username.isBlank()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "username is required");
        }
        UserEntity u = userRepository.lambdaQuery().eq(UserEntity::getUsername, username.trim()).one();
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user " + username + " not found");
        }
        UserContext.set(CurrentUser.user(u.getId(), u.getUsername(), Role.valueOf(u.getRole()), null, 0));
        try {
            HealthAgentTools.ToolResult r = tools.run(tool, u.getId(), sessionId);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("tool", r.name());
            out.put("title", r.title());
            out.put("summary", r.summary());
            out.put("data", r.data());
            out.put("disclaimer", "用于健康管理辅助，不作为临床诊断依据。");
            return out;
        } finally {
            UserContext.clear();
        }
    }

    private void authorize(String token) {
        String expected = props.getAgent().getToolsToken();
        if (expected == null || expected.isBlank()) {
            throw new BizException(ErrorCode.FORBIDDEN, "agent tools API is disabled (set MYOGUARD_AGENT_TOOLS_TOKEN)");
        }
        if (token == null || !MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8))) {
            throw new BizException(ErrorCode.UNAUTHORIZED, "invalid X-Agent-Token");
        }
    }
}
