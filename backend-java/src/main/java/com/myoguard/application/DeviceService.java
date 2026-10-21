package com.myoguard.application;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.PageResult;
import com.myoguard.config.JacksonConfig;
import com.myoguard.domain.enums.DeviceStatus;
import com.myoguard.dto.BindRequest;
import com.myoguard.dto.DeviceCreateRequest;
import com.myoguard.dto.DeviceUpdateRequest;
import com.myoguard.dto.HeartbeatRequest;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.entity.UserEntity;
import com.myoguard.infrastructure.redis.DeviceOnlineService;
import com.myoguard.infrastructure.redis.DeviceOnlineService.DeviceLiveStatus;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.UserRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.security.PasswordService;
import com.myoguard.security.UserContext;
import com.myoguard.vo.DeviceStatusVO;
import com.myoguard.vo.DeviceVO;
import com.myoguard.vo.HeartbeatVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/** Device registry; live status (online, battery, current session) comes from Redis. */
@Service
@RequiredArgsConstructor
public class DeviceService {
    private final DeviceRepository deviceRepository;
    private final SessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final DeviceOnlineService online;
    private final PasswordService passwordService;
    private final AccessGuard guard;

    private DeviceEntity require(Long id) {
        DeviceEntity d = deviceRepository.getById(id);
        if (d == null) {
            throw new BizException(ErrorCode.DEVICE_NOT_FOUND, "device " + id + " not found");
        }
        return d;
    }

    private void checkVisible(CurrentUser u, DeviceEntity d) {
        if (!u.isPrivileged() && d.getBoundUserId() != null && !d.getBoundUserId().equals(u.userId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "device is bound to another user");
        }
    }

    private static LocalDateTime toTime(Long ms) {
        return ms == null ? null : LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), JacksonConfig.ZONE);
    }

    private static String statusOf(DeviceLiveStatus live, SessionEntity active) {
        if (active != null) return DeviceStatus.BUSY.name();
        return live.online() ? DeviceStatus.ONLINE.name() : DeviceStatus.OFFLINE.name();
    }

    private DeviceVO toVO(DeviceEntity d) {
        DeviceLiveStatus live = online.get(d.getId());
        SessionEntity active = sessionRepository.activeOnDevice(d.getId(), null);
        return DeviceVO.builder().deviceId(d.getId()).deviceCode(d.getDeviceCode()).name(d.getName())
                .deviceType(d.getDeviceType()).firmwareVersion(live.firmwareVersion() != null ? live.firmwareVersion() : d.getFirmwareVersion())
                .channelCount(d.getChannelCount()).defaultSamplingRate(d.getDefaultSamplingRate())
                .status(statusOf(live, active))
                .battery(live.battery() != null ? live.battery() : d.getBattery())
                .boundUserId(d.getBoundUserId()).currentSessionId(active != null ? active.getId() : live.currentSessionId())
                .lastSeen(live.lastSeenMs() != null ? toTime(live.lastSeenMs()) : d.getLastSeen())
                .createdAt(d.getCreatedAt()).build();
    }

    public DeviceVO register(DeviceCreateRequest req) {
        CurrentUser u = guard.requirePrivileged();
        if (deviceRepository.lambdaQuery().eq(DeviceEntity::getDeviceCode, req.getDeviceCode()).count() > 0) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "deviceCode already registered");
        }
        String secret = passwordService.newDeviceSecret();
        DeviceEntity d = new DeviceEntity();
        d.setDeviceCode(req.getDeviceCode());
        d.setName(req.getName() == null ? req.getDeviceCode() : req.getName());
        d.setDeviceType(req.getDeviceType() == null ? "EMG_PATCH" : req.getDeviceType());
        d.setFirmwareVersion(req.getFirmwareVersion());
        d.setChannelCount(req.getChannelCount() == null ? 12 : req.getChannelCount());
        d.setDefaultSamplingRate(req.getDefaultSamplingRate() == null ? 1000 : req.getDefaultSamplingRate());
        d.setSecretHash(passwordService.hashSecret(secret));
        d.setStatus(DeviceStatus.OFFLINE.name());
        d.setCreatedBy(u.userId());
        deviceRepository.save(d);
        DeviceVO vo = toVO(d);
        vo.setDeviceSecret(secret);
        return vo;
    }

    public PageResult<DeviceVO> list(long page, long pageSize, String status) {
        CurrentUser u = guard.user();
        List<DeviceEntity> all = deviceRepository.lambdaQuery()
                .and(!u.isPrivileged(), w -> w.eq(DeviceEntity::getBoundUserId, u.userId()).or().isNull(DeviceEntity::getBoundUserId))
                .orderByAsc(DeviceEntity::getCreatedAt).list();
        List<DeviceVO> vos = all.stream().map(this::toVO)
                .filter(v -> status == null || status.isBlank() || status.equalsIgnoreCase(v.getStatus())).toList();
        return PageResult.ofList(vos, page, pageSize);
    }

    public DeviceVO detail(Long id) {
        DeviceEntity d = require(id);
        checkVisible(guard.user(), d);
        return toVO(d);
    }

    public DeviceVO update(Long id, DeviceUpdateRequest req) {
        CurrentUser u = guard.user();
        DeviceEntity d = require(id);
        if (!u.isPrivileged() && !u.userId().equals(d.getBoundUserId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "only the bound user or an administrator may update the device");
        }
        if (req.getName() != null) d.setName(req.getName());
        if (req.getDeviceType() != null) d.setDeviceType(req.getDeviceType());
        if (req.getFirmwareVersion() != null) d.setFirmwareVersion(req.getFirmwareVersion());
        if (req.getChannelCount() != null) d.setChannelCount(req.getChannelCount());
        if (req.getDefaultSamplingRate() != null) d.setDefaultSamplingRate(req.getDefaultSamplingRate());
        deviceRepository.updateById(d);
        return toVO(d);
    }

    public DeviceVO bind(Long id, BindRequest req) {
        CurrentUser u = guard.user();
        DeviceEntity d = require(id);
        Long target = req == null || req.getUserId() == null ? u.userId() : req.getUserId();
        if (!u.isPrivileged() && !target.equals(u.userId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "can only bind devices to yourself");
        }
        UserEntity user = userRepository.getById(target);
        if (user == null) {
            throw new BizException(ErrorCode.USER_NOT_FOUND, "user " + target + " not found");
        }
        if (d.getBoundUserId() != null && !d.getBoundUserId().equals(target)) {
            throw new BizException(ErrorCode.DEVICE_ALREADY_BOUND, "device already bound to another user");
        }
        deviceRepository.lambdaUpdate().set(DeviceEntity::getBoundUserId, target).eq(DeviceEntity::getId, id).update();
        d.setBoundUserId(target);
        return toVO(d);
    }

    public DeviceVO unbind(Long id) {
        CurrentUser u = guard.user();
        DeviceEntity d = require(id);
        if (!u.isPrivileged() && !u.userId().equals(d.getBoundUserId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "only the bound user or an administrator may unbind");
        }
        deviceRepository.lambdaUpdate().set(DeviceEntity::getBoundUserId, null).eq(DeviceEntity::getId, id).update();
        d.setBoundUserId(null);
        return toVO(d);
    }

    /** Device-side heartbeat: JWT (bound user / privileged) or X-Device-Secret. */
    public HeartbeatVO heartbeat(Long id, HeartbeatRequest req) {
        CurrentUser p = UserContext.require();
        DeviceEntity d = require(id);
        if (p.device()) {
            if (!passwordService.matchesSecret(p.deviceSecret(), d.getSecretHash())) {
                throw new BizException(ErrorCode.UNAUTHORIZED, "invalid device secret");
            }
        } else if (!p.isPrivileged() && d.getBoundUserId() != null && !d.getBoundUserId().equals(p.userId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "device is bound to another user");
        }
        HeartbeatRequest r = req == null ? new HeartbeatRequest() : req;
        online.heartbeat(id, r.getBattery(), r.getSignal(), r.getFirmwareVersion());
        online.markTransport(id, "HTTP");
        deviceRepository.lambdaUpdate()
                .set(DeviceEntity::getLastSeen, LocalDateTime.now(JacksonConfig.ZONE))
                .set(r.getBattery() != null, DeviceEntity::getBattery, r.getBattery())
                .set(r.getFirmwareVersion() != null, DeviceEntity::getFirmwareVersion, r.getFirmwareVersion())
                .set(DeviceEntity::getStatus, DeviceStatus.ONLINE.name())
                .eq(DeviceEntity::getId, id).update();
        return new HeartbeatVO(System.currentTimeMillis(), DeviceStatus.ONLINE.name(), online.get(id).currentSessionId());
    }

    public DeviceStatusVO status(Long id) {
        DeviceEntity d = require(id);
        checkVisible(guard.user(), d);
        DeviceLiveStatus live = online.get(id);
        SessionEntity active = sessionRepository.activeOnDevice(id, null);
        return DeviceStatusVO.builder().deviceId(id)
                .status(statusOf(live, active))
                .battery(live.battery() != null ? live.battery() : d.getBattery())
                .signal(live.signal())
                .firmwareVersion(live.firmwareVersion() != null ? live.firmwareVersion() : d.getFirmwareVersion())
                .currentSessionId(active != null ? active.getId() : live.currentSessionId())
                .lastSeen(live.lastSeenMs() != null ? toTime(live.lastSeenMs()) : d.getLastSeen())
                .transport(live.transport())
                .build();
    }

    public long countOnline(List<Long> deviceIds) {
        return deviceIds.stream().filter(id -> online.get(id).online()).count();
    }
}
