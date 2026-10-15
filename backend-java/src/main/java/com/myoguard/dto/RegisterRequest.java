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
public class RegisterRequest {
    private @NotBlank @Size(min = 3, max = 32) String username;
    private @NotBlank @Size(min = 6, max = 64) String password;
    private @Size(max = 64) String nickname;
    private @Email String email;
}
