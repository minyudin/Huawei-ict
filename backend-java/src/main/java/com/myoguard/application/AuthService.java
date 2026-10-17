package com.myoguard.application;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.domain.enums.Role;
import com.myoguard.config.JacksonConfig;
import com.myoguard.dto.ChangePasswordRequest;
import com.myoguard.dto.LoginRequest;
import com.myoguard.dto.RegisterRequest;
import com.myoguard.entity.UserEntity;
import com.myoguard.infrastructure.redis.TokenBlacklistService;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.JwtService;
import com.myoguard.security.PasswordService;
import com.myoguard.security.UserContext;
import com.myoguard.vo.LoginVO;
import com.myoguard.vo.UserVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AuthService {
    private final UserRepository userRepository;
    private final PasswordService passwordService;
    private final JwtService jwtService;
    private final TokenBlacklistService blacklist;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String TEMP_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

    public Map<String, Object> register(RegisterRequest req) {
        if (userRepository.lambdaQuery().eq(UserEntity::getUsername, req.getUsername()).count() > 0) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "username already exists");
        }
        UserEntity u = new UserEntity();
        u.setUsername(req.getUsername());
        u.setPasswordHash(passwordService.hashPassword(req.getPassword()));
        u.setNickname(req.getNickname() == null || req.getNickname().isBlank() ? req.getUsername() : req.getNickname());
        u.setEmail(req.getEmail());
        u.setRole(Role.USER.name());
        userRepository.save(u);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("userId", u.getId());
        out.put("username", u.getUsername());
        out.put("nickname", u.getNickname());
        return out;
    }

    public LoginVO login(LoginRequest req) {
        UserEntity u = userRepository.lambdaQuery().eq(UserEntity::getUsername, req.getUsername()).one();
        if (u == null || !passwordService.matchesPassword(req.getPassword(), u.getPasswordHash())) {
            throw new BizException(ErrorCode.INVALID_USERNAME_OR_PASSWORD, "invalid username or password");
        }
        String token = jwtService.issue(u.getId(), u.getUsername(), Role.valueOf(u.getRole()));
        return new LoginVO(token, jwtService.expiresInSeconds(), UserService.toVO(u));
    }

    public UserVO me() {
        CurrentUser cu = UserContext.requireUser();
        UserEntity u = userRepository.getById(cu.userId());
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user not found");
        }
        return UserService.toVO(u);
    }

    public void changePassword(ChangePasswordRequest req) {
        UserEntity u = current();
        // INVALID_PARAM, not INVALID_USERNAME_OR_PASSWORD: a 401 would sign the user out
        if (!passwordService.matchesPassword(req.getOldPassword(), u.getPasswordHash())) {
            throw new BizException(ErrorCode.INVALID_PARAM, "当前密码不正确");
        }
        if (req.getOldPassword().equals(req.getNewPassword())) {
            throw new BizException(ErrorCode.INVALID_PARAM, "新密码不能与当前密码相同");
        }
        u.setPasswordHash(passwordService.hashPassword(req.getNewPassword()));
        userRepository.updateById(u);
    }

    /** ADMIN: sets a random temporary password for a user who forgot theirs; shown once to the admin. */
    public Map<String, Object> resetPassword(String username) {
        if (!UserContext.requireUser().isAdmin()) {
            throw new BizException(ErrorCode.FORBIDDEN, "仅管理员可以重置密码");
        }
        UserEntity u = userRepository.lambdaQuery().eq(UserEntity::getUsername, username.trim()).one();
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "用户 " + username + " 不存在");
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 10; i++) {
            sb.append(TEMP_CHARS.charAt(RANDOM.nextInt(TEMP_CHARS.length())));
        }
        u.setPasswordHash(passwordService.hashPassword(sb.toString()));
        userRepository.updateById(u);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("username", u.getUsername());
        out.put("temporaryPassword", sb.toString());
        return out;
    }

    public UserVO consent() {
        UserEntity u = current();
        if (u.getConsentAt() == null) {
            u.setConsentAt(LocalDateTime.now(JacksonConfig.ZONE));
            userRepository.updateById(u);
        }
        return UserService.toVO(u);
    }

    private UserEntity current() {
        UserEntity u = userRepository.getById(UserContext.requireUser().userId());
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user not found");
        }
        return u;
    }

    public void logout() {
        CurrentUser cu = UserContext.requireUser();
        blacklist.blacklist(cu.tokenId(), cu.tokenExpiresAtMs());
    }
}
