package com.myoguard.common;

import com.fasterxml.jackson.annotation.JsonValue;

/** Epoch-millisecond value for use inside Map payloads: always serialized as a JSON number. */
public record EpochMs(@JsonValue long value) {
    public static EpochMs of(Long v) {
        return new EpochMs(v == null ? 0L : v);
    }
}
