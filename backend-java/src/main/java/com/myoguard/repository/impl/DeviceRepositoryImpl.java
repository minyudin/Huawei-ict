package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.DeviceEntity;
import com.myoguard.repository.DeviceRepository;
import com.myoguard.repository.mapper.DeviceMapper;
import org.springframework.stereotype.Repository;

@Repository
public class DeviceRepositoryImpl extends ServiceImpl<DeviceMapper, DeviceEntity> implements DeviceRepository {
}
