package com.myoguard.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** Executor for long background jobs (file-import analysis, model evaluation, registry sync). */
@Configuration
@EnableScheduling
public class AsyncConfig {
    public static final String BACKGROUND = "backgroundExecutor";

    @Bean(name = BACKGROUND)
    public ThreadPoolTaskExecutor backgroundExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(3);
        ex.setMaxPoolSize(6);
        ex.setQueueCapacity(100);
        ex.setThreadNamePrefix("background-");
        ex.setWaitForTasksToCompleteOnShutdown(false);
        ex.initialize();
        return ex;
    }
}
