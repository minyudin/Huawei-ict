package com.myoguard.vo;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserVO {
    private Long userId;
    private String username;
    private String nickname;
    private String email;
    private String role;
    private String gender;
    private Integer age;
    private Double heightCm;
    private Double weightKg;
    private String occupation;
    private LocalDateTime consentAt;
    private LocalDateTime createdAt;
}
