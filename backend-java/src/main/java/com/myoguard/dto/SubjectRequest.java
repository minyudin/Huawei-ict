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
public class SubjectRequest {
    private @Size(max = 64) String subjectCode;
    private String gender;
    private @Min(1) @Max(150) Integer age;
    private Double heightCm;
    private Double weightKg;
    private String groupName;
    private String remarks;
    private Long experimentId;
}
