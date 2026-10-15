package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.BaselineEntity;
import com.myoguard.repository.BaselineRepository;
import com.myoguard.repository.mapper.BaselineMapper;
import org.springframework.stereotype.Repository;

@Repository
public class BaselineRepositoryImpl extends ServiceImpl<BaselineMapper, BaselineEntity> implements BaselineRepository {
}
