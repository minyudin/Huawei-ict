package com.myoguard.controller;

import com.myoguard.application.BaselineService;
import com.myoguard.application.UserService;
import com.myoguard.common.ApiResponse;
import com.myoguard.dto.BaselineBuildRequest;
import com.myoguard.dto.HealthProfileRequest;
import com.myoguard.dto.UpdateUserRequest;
import com.myoguard.vo.BaselineVO;
import com.myoguard.vo.HealthProfileVO;
import com.myoguard.vo.UserVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Users, health profile (section 4) and personal baseline (section 12.1/12.2). */
@RestController
@RequestMapping("/api/v1/users/{userId}")
@RequiredArgsConstructor
public class UserController {
    private final UserService userService;
    private final BaselineService baselineService;

    @GetMapping
    public ApiResponse<UserVO> get(@PathVariable Long userId) {
        return ApiResponse.ok(userService.get(userId));
    }

    @PutMapping
    public ApiResponse<UserVO> update(@PathVariable Long userId, @Valid @RequestBody UpdateUserRequest req) {
        return ApiResponse.ok(userService.update(userId, req));
    }

    @GetMapping("/health-profile")
    public ApiResponse<HealthProfileVO> healthProfile(@PathVariable Long userId) {
        return ApiResponse.ok(userService.getHealthProfile(userId));
    }

    @PutMapping("/health-profile")
    public ApiResponse<HealthProfileVO> updateHealthProfile(@PathVariable Long userId, @Valid @RequestBody HealthProfileRequest req) {
        return ApiResponse.ok(userService.updateHealthProfile(userId, req));
    }

    /** data = null when no baseline has been built yet. */
    @GetMapping("/baseline")
    public ApiResponse<BaselineVO> baseline(@PathVariable Long userId) {
        return ApiResponse.ok(baselineService.get(userId));
    }

    @PostMapping("/baseline/build")
    public ApiResponse<BaselineVO> build(@PathVariable Long userId, @RequestBody(required = false) BaselineBuildRequest req) {
        return ApiResponse.ok(baselineService.build(userId, req));
    }
}
