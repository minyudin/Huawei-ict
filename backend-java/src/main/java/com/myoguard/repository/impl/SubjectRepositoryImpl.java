package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.SubjectEntity;
import com.myoguard.repository.SubjectRepository;
import com.myoguard.repository.mapper.SubjectMapper;
import org.springframework.stereotype.Repository;

@Repository
public class SubjectRepositoryImpl extends ServiceImpl<SubjectMapper, SubjectEntity> implements SubjectRepository {
}
