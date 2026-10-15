package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.ConversationEntity;
import com.myoguard.repository.ConversationRepository;
import com.myoguard.repository.mapper.ConversationMapper;
import org.springframework.stereotype.Repository;

@Repository
public class ConversationRepositoryImpl extends ServiceImpl<ConversationMapper, ConversationEntity> implements ConversationRepository {
}
