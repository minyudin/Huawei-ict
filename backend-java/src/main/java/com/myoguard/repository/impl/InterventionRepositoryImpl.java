package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.InterventionEntity;
import com.myoguard.repository.InterventionRepository;
import com.myoguard.repository.mapper.InterventionMapper;
import org.springframework.stereotype.Repository;

@Repository
public class InterventionRepositoryImpl extends ServiceImpl<InterventionMapper, InterventionEntity> implements InterventionRepository {
}
