package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.RiskEventEntity;
import com.myoguard.repository.RiskEventRepository;
import com.myoguard.repository.mapper.RiskEventMapper;
import org.springframework.stereotype.Repository;

@Repository
public class RiskEventRepositoryImpl extends ServiceImpl<RiskEventMapper, RiskEventEntity> implements RiskEventRepository {
}
