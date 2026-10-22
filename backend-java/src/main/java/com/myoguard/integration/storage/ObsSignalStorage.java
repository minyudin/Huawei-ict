package com.myoguard.integration.storage;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.myoguard.config.MyoGuardProperties;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

/**
 * Raw EMG on Huawei Cloud OBS. Selected with {@code myoguard.storage.type=OBS}; setup in
 * docs/MyoGuard_OBS接入说明.md.
 *
 * <p>Layout in the bucket: {@code sessions/{id}/raw_{CHANNEL}.npy} (same NPY files as the local store) and
 * {@code sessions/{id}/metadata.json}.
 *
 * <p>How it behaves (object storage has no cheap append, and the callers write / read very often):
 * <ul>
 *   <li><b>Live session</b>: samples are appended to a local staging directory (the same code as the local file
 *       store, so writes never wait for the network).</li>
 *   <li><b>Session finished</b>: the NPY files and metadata.json are uploaded by a background thread (the "finish"
 *       request does not wait), then the staging copy is deleted. If an upload fails, the staging copy is kept,
 *       keeps serving reads, and the upload is retried (at start-up and every 5 minutes).</li>
 *   <li><b>Reads of finished sessions</b> (replay, export, spectrogram, EMG segments) are ranged GETs against OBS,
 *       served through an in-memory cache of 256 KiB blocks (default 64 MB).</li>
 *   <li><b>Sessions recorded before the switch</b> to OBS are still read (read-only) from the original local
 *       directory {@code myoguard.storage.root} when the bucket does not have them.</li>
 * </ul>
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "myoguard.storage.type", havingValue = "OBS")
public class ObsSignalStorage implements SignalStorage {
    private static final String PREFIX = "sessions/";
    private static final int BLOCK_BYTES = 256 * 1024; // multiple of 4 (float32)
    private static final long RETRY_MIN_AGE_MS = 30 * 60_000L;

    private record ObjectInfo(long size, int headerLen) {
    }

    private final String bucket;
    private final ObjectStore store;
    private final Path stagingRoot;
    private final LocalFileSignalStorage staging;
    /** Read-only view of the original local store, so sessions recorded before switching to OBS stay readable. */
    private final LocalFileSignalStorage legacy;
    private final ObjectMapper mapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
    private final Map<String, byte[]> blocks;
    private final Map<String, ObjectInfo> infos = new ConcurrentHashMap<>();
    private final Set<Long> uploading = ConcurrentHashMap.newKeySet();
    private final ScheduledExecutorService worker;
    private volatile String health;

    @Autowired
    public ObsSignalStorage(MyoGuardProperties props) {
        this(requireConfigured(props.getStorage()), new ObsObjectStore(props.getStorage().getObs()));
    }

    /** Also used with an in-memory {@link ObjectStore}. */
    ObsSignalStorage(MyoGuardProperties.Storage storageCfg, ObjectStore store) {
        MyoGuardProperties.Obs cfg = storageCfg.getObs();
        this.bucket = cfg.getBucket();
        this.store = store;
        this.stagingRoot = Path.of(cfg.getStagingRoot()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(stagingRoot);
            this.staging = new LocalFileSignalStorage(propsWithRoot(cfg.getStagingRoot()));
            this.legacy = new LocalFileSignalStorage(propsWithRoot(storageCfg.getRoot()));
        } catch (IOException e) {
            throw new UncheckedIOException("cannot create the OBS staging directory " + stagingRoot, e);
        }
        final int maxBlocks = Math.max(4, (int) (Math.max(1, cfg.getCacheMb()) * 1024L * 1024L / BLOCK_BYTES));
        this.blocks = Collections.synchronizedMap(new LinkedHashMap<String, byte[]>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                return size() > maxBlocks;
            }
        });
        this.worker = Executors.newScheduledThreadPool(2, r -> {
            Thread t = new Thread(r, "obs-storage");
            t.setDaemon(true);
            return t;
        });
        log.info("ObsSignalStorage: bucket={} endpoint={} staging={} cache={} MB", bucket, cfg.getEndpoint(), stagingRoot, cfg.getCacheMb());
        worker.execute(() -> guarded(() -> retryPending(0)));
        worker.scheduleWithFixedDelay(() -> guarded(this::refreshHealth), 0, 30, TimeUnit.SECONDS);
        worker.scheduleWithFixedDelay(() -> guarded(() -> retryPending(RETRY_MIN_AGE_MS)), 5, 5, TimeUnit.MINUTES);
    }

    private static MyoGuardProperties propsWithRoot(String root) {
        MyoGuardProperties p = new MyoGuardProperties();
        p.getStorage().setRoot(root);
        return p;
    }

    private static MyoGuardProperties.Storage requireConfigured(MyoGuardProperties.Storage storageCfg) {
        MyoGuardProperties.Obs c = storageCfg.getObs();
        List<String> missing = new ArrayList<>();
        if (isBlank(c.getEndpoint())) missing.add("OBS_ENDPOINT");
        if (isBlank(c.getBucket())) missing.add("OBS_BUCKET");
        if (isBlank(c.getAccessKey())) missing.add("OBS_ACCESS_KEY");
        if (isBlank(c.getSecretKey())) missing.add("OBS_SECRET_KEY");
        if (!missing.isEmpty()) {
            throw new IllegalStateException("myoguard.storage.type=OBS needs " + String.join(", ", missing)
                    + " (see docs/MyoGuard_OBS接入说明.md; set MYOGUARD_STORAGE_TYPE=LOCAL_FILE to keep data on disk)");
        }
        return storageCfg;
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    /** A scheduled task that throws is never run again — log instead. */
    private static void guarded(Runnable r) {
        try {
            r.run();
        } catch (Throwable t) {
            log.warn("OBS background task failed: {}", t.toString());
        }
    }

    // ---------------------------------------------------------------- naming

    private static String objectKey(Long sessionId, String channel) {
        return PREFIX + sessionId + "/raw_" + channel + ".npy";
    }

    private static String metaKey(Long sessionId) {
        return PREFIX + sessionId + "/metadata.json";
    }

    private String url(String key) {
        return "obs://" + bucket + "/" + key;
    }

    private Path dir(Long sessionId) {
        return stagingRoot.resolve(String.valueOf(sessionId));
    }

    private boolean hasLocal(Long sessionId, String channel) {
        Path d = dir(sessionId);
        return Files.exists(d.resolve("raw_" + channel + ".f32.part")) || Files.exists(d.resolve("raw_" + channel + ".npy"));
    }

    // ---------------------------------------------------------------- SignalStorage

    @Override
    public String storageType() {
        return "OBS";
    }

    @Override
    public String open(Long sessionId, List<String> channels, int samplingRate) {
        invalidate(sessionId);
        staging.open(sessionId, channels, samplingRate);
        return url(PREFIX + sessionId);
    }

    @Override
    public void append(Long sessionId, Map<String, float[]> samples) {
        staging.append(sessionId, samples);
    }

    @Override
    public String writeAll(Long sessionId, Map<String, float[]> data, int samplingRate) {
        invalidate(sessionId);
        staging.writeAll(sessionId, data, samplingRate);
        return url(PREFIX + sessionId);
    }

    @Override
    public void finalizeSession(Long sessionId, Map<String, Object> metadata) {
        staging.finalizeSession(sessionId, metadata); // closes channels, writes the NPY headers and a local metadata.json
        if (listFiles(dir(sessionId), "raw_", ".npy").isEmpty()) {
            return; // nothing was recorded
        }
        Map<String, Object> meta = metadata == null ? new LinkedHashMap<>() : new LinkedHashMap<>(metadata);
        if (uploading.add(sessionId)) {
            worker.execute(() -> uploadAndRelease(sessionId, meta));
        }
    }

    @Override
    public long sampleCount(Long sessionId, String channel) {
        if (hasLocal(sessionId, channel)) {
            return staging.sampleCount(sessionId, channel);
        }
        ObjectInfo info = remoteInfo(sessionId, channel);
        if (info == null) {
            return legacy.sampleCount(sessionId, channel); // recorded before the switch to OBS
        }
        return (info.size() - info.headerLen()) / 4;
    }

    @Override
    public float[] read(Long sessionId, String channel, long startSample, int count) {
        if (hasLocal(sessionId, channel)) {
            return staging.read(sessionId, channel, startSample, count);
        }
        ObjectInfo info = remoteInfo(sessionId, channel);
        if (info == null) {
            return legacy.read(sessionId, channel, startSample, count);
        }
        return remoteRead(sessionId, channel, info, startSample, count);
    }

    @Override
    public List<StoredFile> files(Long sessionId, List<String> channels) {
        return channels.stream().map(c -> new StoredFile(c, url(objectKey(sessionId, c)))).toList();
    }

    @Override
    public String healthCheck() {
        String h = health;
        return h == null ? "CHECKING" : h;
    }

    // ---------------------------------------------------------------- reads from OBS

    /** Size and NPY header length of a finished channel object; null when it is not in the bucket. */
    private ObjectInfo remoteInfo(Long sessionId, String channel) {
        String key = objectKey(sessionId, channel);
        ObjectInfo cached = infos.get(key);
        if (cached != null) {
            return cached;
        }
        long size = store.size(key);
        if (size < 0) {
            return null;
        }
        byte[] head = store.range(key, 0, Math.min(size, 256) - 1);
        int headerLen = NpyFormat.headerLength(head);
        if (headerLen <= 0 || headerLen > size) {
            throw new IllegalStateException("object " + url(key) + " is not a valid .npy file");
        }
        ObjectInfo info = new ObjectInfo(size, headerLen);
        infos.put(key, info);
        return info;
    }

    private float[] remoteRead(Long sessionId, String channel, ObjectInfo info, long startSample, int count) {
        long total = (info.size() - info.headerLen()) / 4;
        long start = Math.max(0, Math.min(startSample, total));
        int n = (int) Math.max(0, Math.min(count, total - start));
        if (n == 0) {
            return new float[0];
        }
        String key = objectKey(sessionId, channel);
        byte[] raw = new byte[n * 4];
        long pos = info.headerLen() + start * 4L;
        int filled = 0;
        while (filled < raw.length) {
            long idx = pos / BLOCK_BYTES;
            byte[] block = block(key, info, idx);
            int off = (int) (pos - idx * BLOCK_BYTES);
            int take = Math.min(raw.length - filled, block.length - off);
            if (take <= 0) {
                break; // the object is shorter than its metadata claimed
            }
            System.arraycopy(block, off, raw, filled, take);
            filled += take;
            pos += take;
        }
        float[] out = new float[filled / 4];
        ByteBuffer.wrap(raw, 0, out.length * 4).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(out);
        return out;
    }

    private byte[] block(String key, ObjectInfo info, long index) {
        String cacheKey = key + "#" + index;
        byte[] hit = blocks.get(cacheKey);
        if (hit != null) {
            return hit;
        }
        long from = index * BLOCK_BYTES;
        long to = Math.min(info.size(), from + BLOCK_BYTES) - 1;
        byte[] data = store.range(key, from, to);
        blocks.put(cacheKey, data);
        return data;
    }

    private void invalidate(Long sessionId) {
        String prefix = PREFIX + sessionId + "/";
        infos.keySet().removeIf(k -> k.startsWith(prefix));
        synchronized (blocks) {
            blocks.keySet().removeIf(k -> k.startsWith(prefix));
        }
    }

    // ---------------------------------------------------------------- upload

    private void uploadAndRelease(Long sessionId, Map<String, Object> meta) {
        try {
            long t0 = System.nanoTime();
            int channels = upload(sessionId, meta);
            if (channels > 0) {
                log.info("session {}: {} channel(s) uploaded to {} in {} ms, local copy released",
                        sessionId, channels, url(PREFIX + sessionId), (System.nanoTime() - t0) / 1_000_000);
            }
        } catch (IOException | RuntimeException e) {
            log.error("session {}: upload to OBS failed ({}); the data stays in {} and the upload is retried automatically",
                    sessionId, e instanceof RuntimeException r ? store.describe(r) : e.toString(), dir(sessionId));
        } finally {
            uploading.remove(sessionId);
        }
    }

    /** Uploads every finished channel file and metadata.json, then deletes the staging copy. Returns the channel count. */
    private int upload(Long sessionId, Map<String, Object> meta) throws IOException {
        Path d = dir(sessionId);
        List<Path> npys = listFiles(d, "raw_", ".npy");
        if (npys.isEmpty()) {
            return 0;
        }
        List<Map<String, Object>> files = new ArrayList<>();
        for (Path p : npys) {
            String name = p.getFileName().toString();
            String channel = name.substring(4, name.length() - 4);
            String key = objectKey(sessionId, channel);
            store.putFile(key, p);
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("channel", channel);
            f.put("path", url(key));
            f.put("sampleCount", localSamples(p));
            files.add(f);
        }
        Map<String, Object> m = new LinkedHashMap<>(meta);
        m.put("storageType", storageType());
        m.put("bucket", bucket);
        m.put("files", files);
        store.putBytes(metaKey(sessionId), mapper.writeValueAsBytes(m), "application/json");
        invalidate(sessionId); // objects were (re)written
        deleteDirectory(d);
        return files.size();
    }

    private static long localSamples(Path npy) throws IOException {
        int headerLen;
        try (InputStream in = Files.newInputStream(npy)) {
            headerLen = NpyFormat.headerLength(in.readNBytes(256));
        }
        return headerLen <= 0 ? 0 : (Files.size(npy) - headerLen) / 4;
    }

    /**
     * Uploads sessions that were finished locally but never reached OBS (upload failed, or the process stopped).
     * Live sessions (still have .part files) are skipped; {@code minAgeMs} protects files written moments ago.
     */
    void retryPending(long minAgeMs) {
        if (!Files.isDirectory(stagingRoot)) {
            return;
        }
        List<Path> dirs;
        try (Stream<Path> s = Files.list(stagingRoot)) {
            dirs = s.filter(Files::isDirectory).sorted().toList();
        } catch (IOException e) {
            log.warn("cannot scan {}: {}", stagingRoot, e.toString());
            return;
        }
        for (Path d : dirs) {
            Long id = sessionIdOf(d);
            if (id == null || uploading.contains(id)) {
                continue;
            }
            if (!listFiles(d, "raw_", ".f32.part").isEmpty() || listFiles(d, "raw_", ".npy").isEmpty()) {
                continue;
            }
            if (minAgeMs > 0 && System.currentTimeMillis() - newestModified(d) < minAgeMs) {
                continue;
            }
            if (uploading.add(id)) {
                log.info("session {}: finished data is not in OBS yet, uploading", id);
                uploadAndRelease(id, readLocalMetadata(d));
            }
        }
    }

    private Map<String, Object> readLocalMetadata(Path d) {
        Path f = d.resolve("metadata.json");
        if (!Files.exists(f)) {
            return new LinkedHashMap<>();
        }
        try {
            return mapper.readValue(f.toFile(), new TypeReference<LinkedHashMap<String, Object>>() {
            });
        } catch (IOException e) {
            return new LinkedHashMap<>();
        }
    }

    private static Long sessionIdOf(Path d) {
        try {
            return Long.parseLong(d.getFileName().toString());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static long newestModified(Path d) {
        try (Stream<Path> s = Files.list(d)) {
            return s.mapToLong(p -> p.toFile().lastModified()).max().orElse(0);
        } catch (IOException e) {
            return 0;
        }
    }

    private static List<Path> listFiles(Path d, String prefix, String suffix) {
        if (!Files.isDirectory(d)) {
            return List.of();
        }
        try (Stream<Path> s = Files.list(d)) {
            return s.filter(p -> {
                String n = p.getFileName().toString();
                return n.startsWith(prefix) && n.endsWith(suffix);
            }).sorted().toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void deleteDirectory(Path d) throws IOException {
        if (!Files.exists(d)) {
            return;
        }
        try (Stream<Path> s = Files.walk(d)) {
            for (Path p : s.sorted(Comparator.reverseOrder()).toList()) {
                Files.deleteIfExists(p);
            }
        }
    }

    // ---------------------------------------------------------------- health / lifecycle

    private void refreshHealth() {
        String result;
        try {
            result = store.bucketReachable() ? "OK" : "ERROR: bucket '" + bucket + "' not found";
        } catch (RuntimeException e) {
            result = "ERROR: " + store.describe(e);
        }
        String previous = health;
        health = result;
        if (!result.equals(previous)) {
            if ("OK".equals(result)) {
                log.info("OBS bucket '{}' is reachable", bucket);
            } else {
                log.warn("OBS check failed — {}", result);
            }
        }
    }

    @PreDestroy
    public void shutdown() {
        worker.shutdown();
        try {
            if (!worker.awaitTermination(5, TimeUnit.SECONDS)) {
                worker.shutdownNow();
            }
        } catch (InterruptedException e) {
            worker.shutdownNow();
            Thread.currentThread().interrupt();
        }
        staging.shutdown();
        legacy.shutdown();
        store.close();
    }
}
