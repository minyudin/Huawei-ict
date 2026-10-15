package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.HealthProfileEntity;
import com.myoguard.repository.HealthProfileRepository;
import com.myoguard.repository.mapper.HealthProfileMapper;
import org.springframework.stereotype.Repository;

@Repository
public class HealthProfileRepositoryImpl extends ServiceImpl<HealthProfileMapper, HealthProfileEntity> implements HealthProfileRepository {
}
