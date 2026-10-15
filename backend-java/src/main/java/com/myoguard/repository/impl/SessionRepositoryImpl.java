package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.SessionEntity;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.mapper.SessionMapper;
import org.springframework.stereotype.Repository;

@Repository
public class SessionRepositoryImpl extends ServiceImpl<SessionMapper, SessionEntity> implements SessionRepository {
}
