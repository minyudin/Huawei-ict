package com.myoguard.integration.storage;

import java.nio.file.Path;
import java.util.List;

/**
 * The few object-store operations ObsSignalStorage needs. Keeping them behind this interface leaves the Huawei SDK
 * in a single class (ObsObjectStore) and lets the storage logic run against an in-memory store.
 */
interface ObjectStore extends AutoCloseable {
    /** Uploads a file under {@code key}, replacing any existing object. */
    void putFile(String key, Path file);

    void putBytes(String key, byte[] data, String contentType);

    /** Object size in bytes, or -1 when the object does not exist. */
    long size(String key);

    /** Bytes {@code [start, endInclusive]} of an existing object. */
    byte[] range(String key, long start, long endInclusive);

    /** At most {@code max} keys below {@code prefix}. */
    List<String> list(String prefix, int max);

    /** True when the bucket exists and the credentials may reach it; throws when the service answers with an error. */
    boolean bucketReachable();

    /** One-line, secret-free description of a failure (HTTP status, service error code, message). */
    String describe(RuntimeException e);

    /** Temporary signed URL that lets a browser GET {@code key} from the private bucket for {@code seconds}. */
    String signedGetUrl(String key, long seconds);

    @Override
    void close();
}
