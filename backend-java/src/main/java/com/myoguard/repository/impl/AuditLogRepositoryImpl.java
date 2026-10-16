package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.AuditLogEntity;
import com.myoguard.repository.AuditLogRepository;
import com.myoguard.repository.mapper.AuditLogMapper;
import org.springframework.stereotype.Repository;

@Repository
public class AuditLogRepositoryImpl extends ServiceImpl<AuditLogMapper, AuditLogEntity> implements AuditLogRepository {
}
