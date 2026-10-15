package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.UserEntity;
import com.myoguard.repository.UserRepository;
import com.myoguard.repository.mapper.UserMapper;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepositoryImpl extends ServiceImpl<UserMapper, UserEntity> implements UserRepository {
}
