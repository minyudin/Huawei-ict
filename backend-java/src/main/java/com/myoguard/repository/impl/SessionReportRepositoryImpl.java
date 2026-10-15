package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.SessionReportEntity;
import com.myoguard.repository.SessionReportRepository;
import com.myoguard.repository.mapper.SessionReportMapper;
import org.springframework.stereotype.Repository;

@Repository
public class SessionReportRepositoryImpl extends ServiceImpl<SessionReportMapper, SessionReportEntity> implements SessionReportRepository {
}
