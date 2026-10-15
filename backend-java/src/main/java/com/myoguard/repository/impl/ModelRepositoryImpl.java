package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.ModelEntity;
import com.myoguard.repository.ModelRepository;
import com.myoguard.repository.mapper.ModelMapper;
import org.springframework.stereotype.Repository;

@Repository
public class ModelRepositoryImpl extends ServiceImpl<ModelMapper, ModelEntity> implements ModelRepository {
}
