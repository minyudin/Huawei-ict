package com.myoguard.controller;

import com.myoguard.application.SessionService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.CreateSessionRequest;
import com.myoguard.dto.SimulationRequest;
import com.myoguard.dto.UpdateSessionFlagsRequest;
import com.myoguard.vo.SessionStateVO;
import com.myoguard.vo.SessionVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** Session CRUD, lifecycle and simulation data source (section 7). */
@RestController
@RequestMapping("/api/v1/sessions")
@RequiredArgsConstructor
public class SessionController {
    private final SessionService sessionService;

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@Valid @RequestBody CreateSessionRequest req) {
        return ApiResponse.ok(sessionService.create(req));
    }

    @GetMapping
    public ApiResponse<PageResult<SessionVO>> list(@RequestParam(defaultValue = "1") long page,
                                                   @RequestParam(defaultValue = "20") long pageSize,
                                                   @RequestParam(required = false) String status,
                                                   @RequestParam(required = false) Long userId,
                                                   @RequestParam(required = false) String sourceType,
                                                   @RequestParam(required = false) Boolean pinned,
                                                   @RequestParam(required = false) Boolean archived) {
        return ApiResponse.ok(sessionService.list(page, pageSize, status, userId, sourceType, pinned, archived));
    }

    @PatchMapping("/{sessionId}")
    public ApiResponse<SessionVO> updateFlags(@PathVariable Long sessionId, @RequestBody UpdateSessionFlagsRequest req) {
        return ApiResponse.ok(sessionService.updateFlags(sessionId, req));
    }

    @GetMapping("/{sessionId}")
    public ApiResponse<SessionVO> detail(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.detail(sessionId));
    }

    @DeleteMapping("/{sessionId}")
    public ApiResponse<Void> delete(@PathVariable Long sessionId) {
        sessionService.delete(sessionId);
        return ApiResponse.ok();
    }

    @PostMapping("/{sessionId}/start")
    public ApiResponse<SessionStateVO> start(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.start(sessionId));
    }

    @PostMapping("/{sessionId}/pause")
    public ApiResponse<SessionStateVO> pause(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.pause(sessionId));
    }

    @PostMapping("/{sessionId}/resume")
    public ApiResponse<SessionStateVO> resume(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.resume(sessionId));
    }

    @PostMapping("/{sessionId}/finish")
    public ApiResponse<SessionStateVO> finish(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.finish(sessionId));
    }

    @PostMapping("/{sessionId}/cancel")
    public ApiResponse<SessionStateVO> cancel(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.cancel(sessionId));
    }

    @PostMapping("/{sessionId}/simulation")
    public ApiResponse<Map<String, Object>> startSimulation(@PathVariable Long sessionId,
                                                            @RequestBody(required = false) SimulationRequest req) {
        return ApiResponse.ok(sessionService.startSimulation(sessionId, req));
    }

    @DeleteMapping("/{sessionId}/simulation")
    public ApiResponse<Map<String, Object>> stopSimulation(@PathVariable Long sessionId) {
        return ApiResponse.ok(sessionService.stopSimulation(sessionId));
    }
}
