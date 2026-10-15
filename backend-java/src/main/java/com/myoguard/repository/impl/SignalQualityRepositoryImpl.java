package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.SignalQualityEntity;
import com.myoguard.repository.SignalQualityRepository;
import com.myoguard.repository.mapper.SignalQualityMapper;
import org.springframework.stereotype.Repository;

@Repository
public class SignalQualityRepositoryImpl extends ServiceImpl<SignalQualityMapper, SignalQualityEntity> implements SignalQualityRepository {
}
