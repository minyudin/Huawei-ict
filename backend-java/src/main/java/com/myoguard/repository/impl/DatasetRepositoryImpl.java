package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.DatasetEntity;
import com.myoguard.repository.DatasetRepository;
import com.myoguard.repository.mapper.DatasetMapper;
import org.springframework.stereotype.Repository;

@Repository
public class DatasetRepositoryImpl extends ServiceImpl<DatasetMapper, DatasetEntity> implements DatasetRepository {
}
