package com.myoguard.application;

import com.myoguard.config.AsyncConfig;
import com.myoguard.config.JacksonConfig;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.Role;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.HealthProfileEntity;
import com.myoguard.entity.UserEntity;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.HealthProfileRepository;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.PasswordService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

/**
 * Idempotent seed data: admin / researcher / demo users, demo health profile, demo device MYO-001
 * (secret "demo-device-secret", stored as SHA-256 hash). Then syncs the model registry and datasets
 * from Python in the background (keeps existing rows when Python is down).
 */
@Slf4j
@Component
public class SeedDataInitializer implements ApplicationRunner {
    private final UserRepository userRepository;
    private final HealthProfileRepository healthProfileRepository;
    private final DeviceRepository deviceRepository;
    private final PasswordService passwordService;
    private final ModelService modelService;
    private final ResearchService researchService;
    private final MyoGuardProperties props;
    private final TaskExecutor background;

    public SeedDataInitializer(UserRepository userRepository, HealthProfileRepository healthProfileRepository,
                               DeviceRepository deviceRepository, PasswordService passwordService, ModelService modelService,
                               ResearchService researchService, MyoGuardProperties props,
                               @Qualifier(AsyncConfig.BACKGROUND) TaskExecutor background) {
        this.userRepository = userRepository;
        this.healthProfileRepository = healthProfileRepository;
        this.deviceRepository = deviceRepository;
        this.passwordService = passwordService;
        this.modelService = modelService;
        this.researchService = researchService;
        this.props = props;
        this.background = background;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (props.getSeed().isEnabled()) {
            seed();
        }
        background.execute(() -> {
            try {
                modelService.syncFromPython();
                researchService.syncDatasets();
            } catch (Exception e) {
                log.warn("startup registry sync failed: {}", e.getMessage());
            }
        });
    }

    private void seed() {
        MyoGuardProperties.Seed s = props.getSeed();
        ensureUser("admin", s.getAdminPassword(), "系统管理员", Role.ADMIN);
        ensureUser("researcher", s.getResearcherPassword(), "科研人员", Role.RESEARCHER);
        UserEntity demo = ensureUser("demo", s.getDemoPassword(), "演示用户", Role.USER);
        if (healthProfileRepository.getById(demo.getId()) == null) {
            HealthProfileEntity h = new HealthProfileEntity();
            h.setUserId(demo.getId());
            h.setAverageSittingMinutes(360);
            h.setExerciseFrequencyPerWeek(2);
            h.setLowBackDiscomfort(true);
            h.setRemarks("演示账号：程序员，日均久坐约 6 小时，偶有腰部酸胀");
            h.setUpdatedAt(LocalDateTime.now(JacksonConfig.ZONE));
            healthProfileRepository.save(h);
        }
        DeviceEntity d = deviceRepository.lambdaQuery().eq(DeviceEntity::getDeviceCode, "MYO-001").one();
        if (d == null) {
            d = new DeviceEntity();
            d.setDeviceCode("MYO-001");
            d.setName("MyoGuard Prototype 01");
            d.setDeviceType("EMG_PATCH");
            d.setFirmwareVersion("0.1.0");
            d.setChannelCount(12);
            d.setDefaultSamplingRate(1000);
            d.setSecretHash(passwordService.hashSecret(props.getSeed().getDemoDeviceSecret()));
            d.setBoundUserId(demo.getId());
            d.setStatus("OFFLINE");
            deviceRepository.save(d);
            log.info("Seeded device MYO-001 (id={}) bound to demo", d.getId());
        } else if (d.getChannelCount() == null || d.getChannelCount() < 12) {
            // databases seeded before the 12-electrode patch decision: upgrade the demo device
            deviceRepository.lambdaUpdate().set(DeviceEntity::getChannelCount, 12).eq(DeviceEntity::getId, d.getId()).update();
            log.info("Upgraded demo device MYO-001 to the 12-electrode FES patch");
        }
    }

    private UserEntity ensureUser(String username, String password, String nickname, Role role) {
        UserEntity u = userRepository.lambdaQuery().eq(UserEntity::getUsername, username).one();
        if (u != null) {
            return u;
        }
        u = new UserEntity();
        u.setUsername(username);
        u.setPasswordHash(passwordService.hashPassword(password));
        u.setNickname(nickname);
        u.setRole(role.name());
        if ("demo".equals(username)) {
            u.setGender("MALE");
            u.setAge(24);
            u.setHeightCm(175.0);
            u.setWeightKg(68.0);
            u.setOccupation("Software Engineer");
        }
        userRepository.save(u);
        log.info("Seeded user {} ({})", username, role);
        if (role != Role.USER && (password.equals("admin123") || password.equals("research123"))) {
            log.warn("Seeded {} account '{}' uses the built-in default password; set MYOGUARD_SEED_{}_PASSWORD before exposing the "
                    + "service to the internet", role, username, role.name());
        }
        return u;
    }
}
