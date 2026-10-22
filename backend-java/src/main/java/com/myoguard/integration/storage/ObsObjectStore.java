package com.myoguard.integration.storage;

import com.myoguard.config.MyoGuardProperties;
import com.obs.services.ObsClient;
import com.obs.services.ObsConfiguration;
import com.obs.services.exception.ObsException;
import com.obs.services.model.GetObjectRequest;
import com.obs.services.model.HttpMethodEnum;
import com.obs.services.model.ListObjectsRequest;
import com.obs.services.model.ObjectListing;
import com.obs.services.model.ObjectMetadata;
import com.obs.services.model.ObsObject;
import com.obs.services.model.TemporarySignatureRequest;
import lombok.extern.slf4j.Slf4j;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.List;

/** {@link ObjectStore} on Huawei Cloud OBS (esdk-obs-java-bundle). The only class that touches the SDK. */
@Slf4j
final class ObsObjectStore implements ObjectStore {
    private final ObsClient client;
    private final String bucket;

    ObsObjectStore(MyoGuardProperties.Obs cfg) {
        ObsConfiguration conf = new ObsConfiguration();
        conf.setEndPoint(normalizeEndpoint(cfg.getEndpoint()));
        conf.setConnectionTimeout(10_000);
        conf.setSocketTimeout(60_000);
        conf.setMaxErrorRetry(2);
        conf.setMaxConnections(32);
        this.client = new ObsClient(cfg.getAccessKey(), cfg.getSecretKey(), conf);
        this.bucket = cfg.getBucket();
    }

    /** "obs.cn-north-4.myhuaweicloud.com" and "https://obs.cn-north-4.myhuaweicloud.com/" both work. */
    static String normalizeEndpoint(String endpoint) {
        String e = endpoint == null ? "" : endpoint.trim();
        while (e.endsWith("/")) {
            e = e.substring(0, e.length() - 1);
        }
        return e.contains("://") ? e : "https://" + e;
    }

    @Override
    public void putFile(String key, Path file) {
        client.putObject(bucket, key, file.toFile());
    }

    @Override
    public void putBytes(String key, byte[] data, String contentType) {
        ObjectMetadata md = new ObjectMetadata();
        md.setContentType(contentType);
        md.setContentLength((long) data.length);
        client.putObject(bucket, key, new ByteArrayInputStream(data), md);
    }

    @Override
    public long size(String key) {
        try {
            Long len = client.getObjectMetadata(bucket, key).getContentLength();
            return len == null ? -1 : len;
        } catch (ObsException e) {
            if (e.getResponseCode() == 404) {
                return -1;
            }
            throw e;
        }
    }

    @Override
    public byte[] range(String key, long start, long endInclusive) {
        GetObjectRequest req = new GetObjectRequest(bucket, key);
        req.setRangeStart(start);
        req.setRangeEnd(endInclusive);
        ObsObject obj = client.getObject(req);
        try (InputStream in = obj.getObjectContent()) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("read of " + key + " failed", e);
        }
    }

    @Override
    public List<String> list(String prefix, int max) {
        ListObjectsRequest req = new ListObjectsRequest(bucket);
        req.setPrefix(prefix);
        req.setMaxKeys(max);
        ObjectListing listing = client.listObjects(req);
        return listing.getObjects().stream().map(ObsObject::getObjectKey).toList();
    }

    @Override
    public boolean bucketReachable() {
        return client.headBucket(bucket);
    }

    @Override
    public String describe(RuntimeException e) {
        if (e instanceof ObsException o) {
            String code = o.getErrorCode() == null ? "" : " " + o.getErrorCode();
            String msg = o.getErrorMessage() == null || o.getErrorMessage().isBlank() ? "" : ": " + o.getErrorMessage();
            return "HTTP " + o.getResponseCode() + code + msg;
        }
        return e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage());
    }

    @Override
    public String signedGetUrl(String key, long seconds) {
        // signing is local (no request to OBS), so this is cheap
        TemporarySignatureRequest req = new TemporarySignatureRequest(HttpMethodEnum.GET, bucket, key, null, seconds);
        return client.createTemporarySignature(req).getSignedUrl();
    }

    @Override
    public void close() {
        try {
            client.close();
        } catch (IOException e) {
            log.debug("closing OBS client: {}", e.getMessage());
        }
    }
}
