package com.myoguard.controller;

import com.myoguard.application.ReplayService;
import com.myoguard.common.ApiResponse;
import com.myoguard.dto.ReplayRequest;
import com.myoguard.dto.SeekRequest;
import com.myoguard.dto.SpeedRequest;
import com.myoguard.vo.ReplayVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Replay (section 17); frames are pushed as REPLAY_FRAME on /ws/session/{sessionId}. */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ReplayController {
    private final ReplayService replayService;

    @PostMapping("/sessions/{sessionId}/replay")
    public ApiResponse<ReplayVO> create(@PathVariable Long sessionId, @RequestBody(required = false) ReplayRequest req) {
        return ApiResponse.ok(replayService.create(sessionId, req));
    }

    @GetMapping("/replays/{replayId}")
    public ApiResponse<ReplayVO> get(@PathVariable Long replayId) {
        return ApiResponse.ok(replayService.get(replayId));
    }

    @PostMapping("/replays/{replayId}/pause")
    public ApiResponse<ReplayVO> pause(@PathVariable Long replayId) {
        return ApiResponse.ok(replayService.pause(replayId));
    }

    @PostMapping("/replays/{replayId}/resume")
    public ApiResponse<ReplayVO> resume(@PathVariable Long replayId) {
        return ApiResponse.ok(replayService.resume(replayId));
    }

    @PostMapping("/replays/{replayId}/stop")
    public ApiResponse<ReplayVO> stop(@PathVariable Long replayId) {
        return ApiResponse.ok(replayService.stop(replayId));
    }

    @PostMapping("/replays/{replayId}/seek")
    public ApiResponse<ReplayVO> seek(@PathVariable Long replayId, @Valid @RequestBody SeekRequest req) {
        return ApiResponse.ok(replayService.seek(replayId, req.getSecond()));
    }

    @PutMapping("/replays/{replayId}/speed")
    public ApiResponse<ReplayVO> speed(@PathVariable Long replayId, @Valid @RequestBody SpeedRequest req) {
        return ApiResponse.ok(replayService.speed(replayId, req.getSpeed()));
    }
}
