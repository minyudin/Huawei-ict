package com.myoguard.integration.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.myoguard.config.MyoGuardProperties;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Local file storage: {root}/{sessionId}/raw_{CHANNEL}.npy + metadata.json.
 * While a session is live, samples are appended as raw little-endian float32 to raw_{CHANNEL}.f32.part;
 * finalizeSession() writes the NPY header and renames to .npy.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "myoguard.storage.type", havingValue = "LOCAL_FILE", matchIfMissing = true)
public class LocalFileSignalStorage implements SignalStorage {
    private final Path root;
    private final String rootDisplay;
    private final Map<Long, Map<String, FileChannel>> open = new ConcurrentHashMap<>();
    private final ObjectMapper mapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);

    public LocalFileSignalStorage(MyoGuardProperties props) throws IOException {
        this.root = Path.of(props.getStorage().getRoot()).toAbsolutePath().normalize();
        Files.createDirectories(root);
        String disp = props.getStorage().getRoot().replace('\\', '/');
        while (disp.startsWith("../") || disp.startsWith("./")) {
            disp = disp.substring(disp.indexOf('/') + 1);
        }
        this.rootDisplay = disp;
        log.info("LocalFileSignalStorage root: {}", root);
    }

    private Path dir(Long sessionId) {
        return root.resolve(String.valueOf(sessionId));
    }

    private Path npy(Long sessionId, String ch) {
        return dir(sessionId).resolve("raw_" + ch + ".npy");
    }

    private Path part(Long sessionId, String ch) {
        return dir(sessionId).resolve("raw_" + ch + ".f32.part");
    }

    @Override
    public String storageType() {
        return "LOCAL_FILE";
    }

    @Override
    public synchronized String open(Long sessionId, List<String> channels, int samplingRate) {
        try {
            Files.createDirectories(dir(sessionId));
            Map<String, FileChannel> map = open.computeIfAbsent(sessionId, k -> new ConcurrentHashMap<>());
            for (String ch : channels) {
                if (map.containsKey(ch)) {
                    continue;
                }
                Path p = part(sessionId, ch);
                Path n = npy(sessionId, ch);
                if (!Files.exists(p) && Files.exists(n)) {
                    // reopen a finalized file: strip header back into a part file
                    convertNpyToPart(n, p);
                }
                map.put(ch, FileChannel.open(p, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.APPEND));
            }
            return storageKey(sessionId);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void convertNpyToPart(Path npyFile, Path partFile) throws IOException {
        byte[] head;
        try (var in = Files.newInputStream(npyFile)) {
            head = in.readNBytes(256);
        }
        int hl = NpyFormat.headerLength(head);
        try (FileChannel src = FileChannel.open(npyFile, StandardOpenOption.READ);
             FileChannel dst = FileChannel.open(partFile, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING)) {
            long size = src.size() - hl;
            long pos = 0;
            while (pos < size) {
                pos += src.transferTo(hl + pos, size - pos, dst);
            }
        }
        Files.delete(npyFile);
    }

    private String storageKey(Long sessionId) {
        return rootDisplay + "/" + sessionId;
    }

    @Override
    public void append(Long sessionId, Map<String, float[]> samples) {
        Map<String, FileChannel> map = open.get(sessionId);
        if (map == null || !map.keySet().containsAll(samples.keySet())) {
            open(sessionId, new ArrayList<>(samples.keySet()), 0);
            map = open.get(sessionId);
        }
        synchronized (map) {
            for (Map.Entry<String, float[]> e : samples.entrySet()) {
                FileChannel fc = map.get(e.getKey());
                if (fc == null || !fc.isOpen()) {
                    continue;
                }
                float[] v = e.getValue();
                ByteBuffer buf = ByteBuffer.allocate(v.length * 4).order(ByteOrder.LITTLE_ENDIAN);
                buf.asFloatBuffer().put(v);
                try {
                    while (buf.hasRemaining()) {
                        fc.write(buf);
                    }
                } catch (IOException ex) {
                    throw new UncheckedIOException(ex);
                }
            }
        }
    }

    @Override
    public synchronized String writeAll(Long sessionId, Map<String, float[]> data, int samplingRate) {
        closeChannels(sessionId);
        try {
            Files.createDirectories(dir(sessionId));
            for (Map.Entry<String, float[]> e : data.entrySet()) {
                Files.deleteIfExists(part(sessionId, e.getKey()));
                float[] v = e.getValue();
                byte[] header = NpyFormat.float32Header(v.length);
                ByteBuffer buf = ByteBuffer.allocate(header.length + v.length * 4).order(ByteOrder.LITTLE_ENDIAN);
                buf.put(header);
                for (float f : v) buf.putFloat(f);
                Files.write(npy(sessionId, e.getKey()), buf.array());
            }
            return storageKey(sessionId);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void closeChannels(Long sessionId) {
        Map<String, FileChannel> map = open.remove(sessionId);
        if (map != null) {
            synchronized (map) {
                for (FileChannel fc : map.values()) {
                    try {
                        fc.force(false);
                        fc.close();
                    } catch (IOException ignore) {
                        // best effort
                    }
                }
            }
        }
    }

    @Override
    public synchronized void finalizeSession(Long sessionId, Map<String, Object> metadata) {
        closeChannels(sessionId);
        try {
            Path d = dir(sessionId);
            if (!Files.exists(d)) {
                return;
            }
            List<Map<String, Object>> files = new ArrayList<>();
            try (var stream = Files.list(d)) {
                for (Path p : stream.toList()) {
                    String name = p.getFileName().toString();
                    if (name.startsWith("raw_") && name.endsWith(".f32.part")) {
                        String ch = name.substring(4, name.length() - ".f32.part".length());
                        long n = Files.size(p) / 4;
                        Path tmp = d.resolve("raw_" + ch + ".npy.tmp");
                        try (FileChannel dst = FileChannel.open(tmp, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING);
                             FileChannel src = FileChannel.open(p, StandardOpenOption.READ)) {
                            dst.write(ByteBuffer.wrap(NpyFormat.float32Header(n)));
                            long pos = 0;
                            long size = n * 4;
                            while (pos < size) {
                                pos += src.transferTo(pos, size - pos, dst);
                            }
                        }
                        Files.move(tmp, npy(sessionId, ch), StandardCopyOption.REPLACE_EXISTING);
                        Files.delete(p);
                    }
                }
            }
            try (var stream = Files.list(d)) {
                for (Path p : stream.toList()) {
                    String name = p.getFileName().toString();
                    if (name.startsWith("raw_") && name.endsWith(".npy")) {
                        String ch = name.substring(4, name.length() - 4);
                        Map<String, Object> f = new LinkedHashMap<>();
                        f.put("channel", ch);
                        f.put("path", storageKey(sessionId) + "/" + name);
                        f.put("sampleCount", sampleCount(sessionId, ch));
                        files.add(f);
                    }
                }
            }
            Map<String, Object> meta = new LinkedHashMap<>(metadata == null ? Map.of() : metadata);
            meta.put("storageType", storageType());
            meta.put("files", files);
            mapper.writeValue(d.resolve("metadata.json").toFile(), meta);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public long sampleCount(Long sessionId, String channel) {
        try {
            Path p = part(sessionId, channel);
            if (Files.exists(p)) {
                return Files.size(p) / 4;
            }
            Path n = npy(sessionId, channel);
            if (Files.exists(n)) {
                return (Files.size(n) - npyHeaderLength(n)) / 4;
            }
            return 0;
        } catch (IOException e) {
            return 0;
        }
    }

    private int npyHeaderLength(Path n) throws IOException {
        try (var in = Files.newInputStream(n)) {
            return NpyFormat.headerLength(in.readNBytes(256));
        }
    }

    @Override
    public float[] read(Long sessionId, String channel, long startSample, int count) {
        try {
            Path p = part(sessionId, channel);
            long offset;
            if (Files.exists(p)) {
                offset = 0;
            } else {
                p = npy(sessionId, channel);
                if (!Files.exists(p)) {
                    return new float[0];
                }
                offset = npyHeaderLength(p);
            }
            try (FileChannel fc = FileChannel.open(p, StandardOpenOption.READ)) {
                long total = (fc.size() - offset) / 4;
                long start = Math.max(0, Math.min(startSample, total));
                int n = (int) Math.max(0, Math.min(count, total - start));
                ByteBuffer buf = ByteBuffer.allocate(n * 4).order(ByteOrder.LITTLE_ENDIAN);
                long pos = offset + start * 4;
                while (buf.hasRemaining()) {
                    int r = fc.read(buf, pos + buf.position());
                    if (r < 0) break;
                }
                buf.flip();
                float[] out = new float[buf.remaining() / 4];
                buf.asFloatBuffer().get(out);
                return out;
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public List<StoredFile> files(Long sessionId, List<String> channels) {
        List<StoredFile> out = new ArrayList<>();
        for (String ch : channels) {
            String name = Files.exists(part(sessionId, ch)) ? "raw_" + ch + ".f32.part" : "raw_" + ch + ".npy";
            out.add(new StoredFile(ch, storageKey(sessionId) + "/" + name));
        }
        return out;
    }

    @PreDestroy
    public void shutdown() {
        for (Long id : List.copyOf(open.keySet())) {
            closeChannels(id);
        }
    }
}
