package com.myoguard;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
@MapperScan("com.myoguard.repository.mapper")
public class MyoGuardApplication {
    public static void main(String[] args) {
        SpringApplication.run(MyoGuardApplication.class, args);
    }
}
