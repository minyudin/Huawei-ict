package com.myoguard.controller;

import com.myoguard.application.AuthService;
import com.myoguard.common.ApiResponse;
import com.myoguard.dto.ChangePasswordRequest;
import com.myoguard.dto.LoginRequest;
import com.myoguard.dto.ResetPasswordRequest;
import com.myoguard.dto.RegisterRequest;
import com.myoguard.vo.LoginVO;
import com.myoguard.vo.UserVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {
    private final AuthService authService;

    @PostMapping("/register")
    public ApiResponse<Map<String, Object>> register(@Valid @RequestBody RegisterRequest req) {
        return ApiResponse.ok(authService.register(req));
    }

    @PostMapping("/login")
    public ApiResponse<LoginVO> login(@Valid @RequestBody LoginRequest req) {
        return ApiResponse.ok(authService.login(req));
    }

    @GetMapping("/me")
    public ApiResponse<UserVO> me() {
        return ApiResponse.ok(authService.me());
    }

    @PostMapping("/password")
    public ApiResponse<Void> changePassword(@Valid @RequestBody ChangePasswordRequest req) {
        authService.changePassword(req);
        return ApiResponse.ok();
    }

    @PostMapping("/password/reset")
    public ApiResponse<Map<String, Object>> resetPassword(@Valid @RequestBody ResetPasswordRequest req) {
        return ApiResponse.ok(authService.resetPassword(req.getUsername()));
    }

    @PostMapping("/consent")
    public ApiResponse<UserVO> consent() {
        return ApiResponse.ok(authService.consent());
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout() {
        authService.logout();
        return ApiResponse.ok();
    }
}
