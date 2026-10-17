package com.myoguard.repository;

import com.baomidou.mybatisplus.extension.service.IService;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.enums.SourceType;
import com.myoguard.entity.SessionEntity;

/** Persistence port for {@link SessionEntity}; implemented with MyBatis-Plus. */
public interface SessionRepository extends IService<SessionEntity> {

    /** The running or paused DEVICE session holding the device, other than {@code exceptId}; null when the device is free. */
    default SessionEntity activeOnDevice(Long deviceId, Long exceptId) {
        if (deviceId == null) {
            return null;
        }
        return lambdaQuery().eq(SessionEntity::getDeviceId, deviceId)
                .eq(SessionEntity::getSourceType, SourceType.DEVICE.name())
                .in(SessionEntity::getStatus, SessionStatus.RUNNING.name(), SessionStatus.PAUSED.name())
                .ne(exceptId != null, SessionEntity::getId, exceptId)
                .orderByDesc(SessionEntity::getId).last("limit 1").one();
    }
}
