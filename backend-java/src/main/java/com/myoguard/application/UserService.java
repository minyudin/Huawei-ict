package com.myoguard.application;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.JacksonConfig;
import com.myoguard.dto.HealthProfileRequest;
import com.myoguard.dto.UpdateUserRequest;
import com.myoguard.entity.HealthProfileEntity;
import com.myoguard.entity.UserEntity;
import com.myoguard.repository.HealthProfileRepository;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.vo.HealthProfileVO;
import com.myoguard.vo.UserVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

/** User profile and health profile (contract section 4). Health profile never stores diagnoses. */
@Service
@RequiredArgsConstructor
public class UserService {
    private final UserRepository userRepository;
    private final HealthProfileRepository healthProfileRepository;
    private final AccessGuard guard;

    public static UserVO toVO(UserEntity u) {
        return UserVO.builder().userId(u.getId()).username(u.getUsername()).nickname(u.getNickname()).email(u.getEmail())
                .role(u.getRole()).gender(u.getGender()).age(u.getAge()).heightCm(u.getHeightCm()).weightKg(u.getWeightKg())
                .occupation(u.getOccupation()).consentAt(u.getConsentAt()).createdAt(u.getCreatedAt()).build();
    }

    private UserEntity require(Long userId) {
        UserEntity u = userRepository.getById(userId);
        if (u == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user " + userId + " not found");
        }
        return u;
    }

    public UserVO get(Long userId) {
        guard.checkUser(userId);
        return toVO(require(userId));
    }

    public UserVO update(Long userId, UpdateUserRequest req) {
        CurrentUser cu = guard.user();
        if (!cu.isAdmin() && !cu.userId().equals(userId)) {
            throw new BizException(ErrorCode.FORBIDDEN, "can only update your own profile");
        }
        UserEntity u = require(userId);
        if (req.getNickname() != null) u.setNickname(req.getNickname());
        if (req.getGender() != null) u.setGender(req.getGender().toUpperCase());
        if (req.getAge() != null) u.setAge(req.getAge());
        if (req.getHeightCm() != null) u.setHeightCm(req.getHeightCm());
        if (req.getWeightKg() != null) u.setWeightKg(req.getWeightKg());
        if (req.getOccupation() != null) u.setOccupation(req.getOccupation());
        userRepository.updateById(u);
        return toVO(u);
    }

    public HealthProfileVO getHealthProfile(Long userId) {
        guard.checkUser(userId);
        require(userId);
        HealthProfileEntity h = healthProfileRepository.getById(userId);
        if (h == null) {
            return HealthProfileVO.builder().userId(userId).lowBackDiscomfort(false).remarks("").build();
        }
        return toVO(h);
    }

    public HealthProfileVO updateHealthProfile(Long userId, HealthProfileRequest req) {
        CurrentUser cu = guard.user();
        if (!cu.isAdmin() && !cu.userId().equals(userId)) {
            throw new BizException(ErrorCode.FORBIDDEN, "can only update your own health profile");
        }
        require(userId);
        HealthProfileEntity h = healthProfileRepository.getById(userId);
        boolean isNew = h == null;
        if (isNew) {
            h = new HealthProfileEntity();
            h.setUserId(userId);
            h.setLowBackDiscomfort(false);
        }
        if (req.getAverageSittingMinutes() != null) h.setAverageSittingMinutes(req.getAverageSittingMinutes());
        if (req.getExerciseFrequencyPerWeek() != null) h.setExerciseFrequencyPerWeek(req.getExerciseFrequencyPerWeek());
        if (req.getLowBackDiscomfort() != null) h.setLowBackDiscomfort(req.getLowBackDiscomfort());
        if (req.getRemarks() != null) h.setRemarks(req.getRemarks());
        h.setUpdatedAt(LocalDateTime.now(JacksonConfig.ZONE));
        if (isNew) healthProfileRepository.save(h);
        else healthProfileRepository.updateById(h);
        return toVO(h);
    }

    private static HealthProfileVO toVO(HealthProfileEntity h) {
        return HealthProfileVO.builder().userId(h.getUserId()).averageSittingMinutes(h.getAverageSittingMinutes())
                .exerciseFrequencyPerWeek(h.getExerciseFrequencyPerWeek())
                .lowBackDiscomfort(Boolean.TRUE.equals(h.getLowBackDiscomfort()))
                .remarks(h.getRemarks() == null ? "" : h.getRemarks()).updatedAt(h.getUpdatedAt()).build();
    }
}
