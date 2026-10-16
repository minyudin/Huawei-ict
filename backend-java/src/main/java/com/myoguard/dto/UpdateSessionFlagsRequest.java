package com.myoguard.dto;

import lombok.Data;

/** PATCH /sessions/{id}: null fields are left unchanged; an empty title resets the name to the default. */
@Data
public class UpdateSessionFlagsRequest {
    private String title;
    private Boolean pinned;
    private Boolean archived;
}
