package com.myoguard.controller;

import com.myoguard.application.SpectrogramService;
import com.myoguard.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** STFT spectrogram of a session's stored raw sEMG. */
@RestController
@RequestMapping("/api/v1/sessions/{sessionId}/spectrogram")
@RequiredArgsConstructor
public class SpectrogramController {
    private final SpectrogramService spectrogramService;

    @GetMapping
    public ApiResponse<Map<String, Object>> get(@PathVariable Long sessionId,
                                                @RequestParam(required = false) String channel,
                                                @RequestParam(required = false) Integer columns,
                                                @RequestParam(required = false) Double fromSecond,
                                                @RequestParam(required = false) Double toSecond) {
        return ApiResponse.ok(spectrogramService.compute(sessionId, channel, columns, fromSecond, toSecond));
    }
}
