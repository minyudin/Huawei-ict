package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.NotificationEntity;
import com.myoguard.repository.NotificationRepository;
import com.myoguard.repository.mapper.NotificationMapper;
import org.springframework.stereotype.Repository;

@Repository
public class NotificationRepositoryImpl extends ServiceImpl<NotificationMapper, NotificationEntity> implements NotificationRepository {
}
