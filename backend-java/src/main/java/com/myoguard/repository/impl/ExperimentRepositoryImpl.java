package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.ExperimentEntity;
import com.myoguard.repository.ExperimentRepository;
import com.myoguard.repository.mapper.ExperimentMapper;
import org.springframework.stereotype.Repository;

@Repository
public class ExperimentRepositoryImpl extends ServiceImpl<ExperimentMapper, ExperimentEntity> implements ExperimentRepository {
}
