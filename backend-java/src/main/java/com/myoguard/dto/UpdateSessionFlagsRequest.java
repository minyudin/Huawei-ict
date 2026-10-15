package com.myoguard.dto;

import lombok.Data;

/** PATCH /sessions/{id}: null fields are left unchanged. */
@Data
public class UpdateSessionFlagsRequest {
    private Boolean pinned;
    private Boolean archived;
}
