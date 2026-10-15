package com.myoguard.dto;

import jakarta.validation.constraints.*;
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
public class UpdateUserRequest {
    private @Size(max = 64) String nickname;
    private String gender;
    private @Min(1) @Max(150) Integer age;
    private @Positive Double heightCm;
    private @Positive Double weightKg;
    private String occupation;
}
