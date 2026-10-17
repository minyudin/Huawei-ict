package com.myoguard.dto;

import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ChangePasswordRequest {
    private @NotBlank String oldPassword;
    private @NotBlank @Size(min = 6, max = 64) String newPassword;
}
