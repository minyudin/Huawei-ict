package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.MessageEntity;
import com.myoguard.repository.MessageRepository;
import com.myoguard.repository.mapper.MessageMapper;
import org.springframework.stereotype.Repository;

@Repository
public class MessageRepositoryImpl extends ServiceImpl<MessageMapper, MessageEntity> implements MessageRepository {
}
