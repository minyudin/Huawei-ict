package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntime;
import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.realtime.WindowJob;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Signals;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.config.AsyncConfig;
import com.myoguard.config.JacksonConfig;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.infrastructure.realtime.RealtimePublisher;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.PredictRequest;
import com.myoguard.integration.ai.dto.PredictResponse;
import com.myoguard.integration.storage.NpyFormat;
import com.myoguard.integration.storage.SignalStorage;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.SessionRepository;
import com.myoguard.repository.SignalQualityRepository;
import com.myoguard.vo.AnalysisSummaryVO;
import com.myoguard.vo.EmgMetadataVO;
import com.myoguard.vo.EmgSegmentVO;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.entity.SignalQualityEntity;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;

/** EMG file import (8.2), raw metadata (8.3) and segment reading (8.4). */
@Slf4j
@Service
public class EmgService {
    private static final int BATCH = 16;
    private final AccessGuard guard;
    private final SignalStorage storage;
    private final SessionRepository sessionRepository;
    private final AnalysisResultRepository analysisRepository;
    private final SignalQualityRepository signalQualityRepository;
    private final SessionRuntimeRegistry registry;
    private final AiClient aiClient;
    private final AnalysisPipelineService pipeline;
    private final SessionSummaryService summaryService;
    private final RealtimePublisher publisher;
    private final JsonCodec json;
    private final MyoGuardProperties props;
    private final TaskExecutor background;

    public EmgService(AccessGuard guard, SignalStorage storage, SessionRepository sessionRepository,
                      AnalysisResultRepository analysisRepository, SignalQualityRepository signalQualityRepository,
                      SessionRuntimeRegistry registry, AiClient aiClient, AnalysisPipelineService pipeline,
                      SessionSummaryService summaryService, RealtimePublisher publisher, JsonCodec json,
                      MyoGuardProperties props, @Qualifier(AsyncConfig.BACKGROUND) TaskExecutor background) {
        this.guard = guard;
        this.storage = storage;
        this.sessionRepository = sessionRepository;
        this.analysisRepository = analysisRepository;
        this.signalQualityRepository = signalQualityRepository;
        this.registry = registry;
        this.aiClient = aiClient;
        this.pipeline = pipeline;
        this.summaryService = summaryService;
        this.publisher = publisher;
        this.json = json;
        this.props = props;
        this.background = background;
    }

    // ---------------------------------------------------------------- import

    public Map<String, Object> importFile(MultipartFile file, Long sessionId, Integer samplingRate, String format) {
        SessionEntity s = guard.session(sessionId);
        // importing replaces the stored raw signal, so it is restricted to file-import sessions
        // (a recorded DEVICE / SIMULATION session must never be overwritten by an upload)
        if (!"FILE_IMPORT".equals(s.getSourceType())) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS,
                    "import requires a session created with sourceType=FILE_IMPORT (this session is " + s.getSourceType() + ")");
        }
        SessionStatus st = SessionStatus.valueOf(s.getStatus());
        if (st == SessionStatus.RUNNING || st == SessionStatus.PAUSED) {
            throw new BizException(ErrorCode.INVALID_SESSION_STATUS, "cannot import into an active session (" + st + ")");
        }
        if (file == null || file.isEmpty()) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "file is empty");
        }
        int fs = samplingRate == null ? s.getSamplingRate() : samplingRate;
        if (fs < 500 || fs > 4000) {
            throw new BizException(ErrorCode.SAMPLING_RATE_INVALID, "samplingRate must be within 500-4000 Hz");
        }
        String fmt = format == null || format.isBlank() ? guessFormat(file.getOriginalFilename()) : format.toUpperCase();
        List<String> channels = SessionRuntimeRegistry.parseChannels(s.getChannels());
        Map<String, float[]> data;
        try {
            data = switch (fmt) {
                case "CSV" -> parseCsv(file, channels);
                case "NPY" -> parseNpy(file.getBytes(), channels);
                case "MAT" -> throw new BizException(ErrorCode.EMG_DATA_INVALID,
                        "MAT import is not supported in this version; please convert to CSV (columns LEFT,RIGHT) or NPY");
                default -> throw new BizException(ErrorCode.INVALID_PARAM, "format must be CSV|NPY|MAT");
            };
        } catch (IOException e) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "cannot read file: " + e.getMessage());
        }
        int n = data.values().iterator().next().length;
        int window = (int) Math.round(props.getRealtime().getWindowSeconds() * fs);
        if (n < window) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "file too short: at least " + window + " samples (one window) required");
        }
        // clear previous analysis of this session (re-import)
        analysisRepository.lambdaUpdate().eq(AnalysisResultEntity::getSessionId, sessionId).remove();
        signalQualityRepository.lambdaUpdate().eq(SignalQualityEntity::getSessionId, sessionId).remove();

        String key = storage.writeAll(sessionId, data, fs);
        double duration = n / (double) fs;
        s.setSamplingRate(fs);
        s.setStatus(SessionStatus.RUNNING.name());
        s.setAnalysisStatus("RUNNING");
        s.setStartTime(LocalDateTime.now(JacksonConfig.ZONE));
        s.setEndTime(null);
        s.setSampleCount((long) n);
        s.setDurationSeconds(duration);
        s.setTimeScale(1.0);
        s.setStorageKey(key);
        s.setStorageType(storage.storageType());
        sessionRepository.updateById(s);

        SessionEntity snapshot = s;
        background.execute(() -> analyzeImported(snapshot, data, fs));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sessionId", sessionId);
        out.put("format", fmt);
        out.put("samplingRate", fs);
        out.put("channels", channels);
        out.put("sampleCount", n);
        out.put("durationSeconds", Views.round(duration, 3));
        out.put("windows", 1 + (n - window) / Math.max(1, (int) Math.round(props.getRealtime().getStepSeconds() * fs)));
        out.put("analysisStatus", "RUNNING");
        out.put("storageKey", key);
        return out;
    }

    private static String guessFormat(String name) {
        if (name == null) return "CSV";
        String l = name.toLowerCase();
        if (l.endsWith(".npy")) return "NPY";
        if (l.endsWith(".mat")) return "MAT";
        return "CSV";
    }

    private Map<String, float[]> parseCsv(MultipartFile file, List<String> channels) throws IOException {
        List<float[]> rows = new ArrayList<>();
        int[] colIdx = null;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            boolean first = true;
            while ((line = br.readLine()) != null) {
                line = line.replace("\uFEFF", "").trim();
                if (line.isEmpty() || line.startsWith("#")) continue;
                String[] parts = line.split("[,;\\t]");
                if (first) {
                    first = false;
                    if (!isNumeric(parts[0].trim())) {
                        colIdx = new int[channels.size()];
                        for (int c = 0; c < channels.size(); c++) {
                            colIdx[c] = -1;
                            for (int j = 0; j < parts.length; j++) {
                                if (parts[j].trim().replace("\"", "").equalsIgnoreCase(channels.get(c))) colIdx[c] = j;
                            }
                            if (colIdx[c] < 0) {
                                throw new BizException(ErrorCode.CHANNEL_MISSING, "CSV header lacks column " + channels.get(c));
                            }
                        }
                        continue;
                    }
                }
                if (colIdx == null) {
                    if (parts.length < channels.size()) {
                        throw new BizException(ErrorCode.CHANNEL_MISSING, "CSV needs " + channels.size() + " columns (" + channels + ")");
                    }
                    colIdx = new int[channels.size()];
                    for (int c = 0; c < channels.size(); c++) colIdx[c] = c;
                }
                float[] row = new float[channels.size()];
                for (int c = 0; c < channels.size(); c++) {
                    try {
                        row[c] = Float.parseFloat(parts[colIdx[c]].trim());
                    } catch (Exception e) {
                        throw new BizException(ErrorCode.EMG_DATA_INVALID, "invalid number in CSV row " + (rows.size() + 1));
                    }
                    if (Float.isNaN(row[c]) || Float.isInfinite(row[c])) {
                        throw new BizException(ErrorCode.EMG_DATA_INVALID, "NaN/Infinity in CSV row " + (rows.size() + 1));
                    }
                }
                rows.add(row);
            }
        }
        Map<String, float[]> out = new LinkedHashMap<>();
        for (int c = 0; c < channels.size(); c++) {
            float[] v = new float[rows.size()];
            for (int i = 0; i < rows.size(); i++) v[i] = rows.get(i)[c];
            out.put(channels.get(c), v);
        }
        if (rows.isEmpty()) {
            throw new BizException(ErrorCode.EMG_DATA_INVALID, "CSV contains no samples");
        }
        return out;
    }

    private static boolean isNumeric(String s) {
        try {
            Double.parseDouble(s);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private Map<String, float[]> parseNpy(byte[] bytes, List<String> channels) throws IOException {
        float[][] cols = NpyFormat.readChannels(bytes);
        if (cols.length < channels.size()) {
            throw new BizException(ErrorCode.CHANNEL_MISSING, "NPY has " + cols.length + " channel(s), session needs " + channels);
        }
        Map<String, float[]> out = new LinkedHashMap<>();
        for (int c = 0; c < channels.size(); c++) {
            out.put(channels.get(c), cols[c]);
        }
        return out;
    }

    private void analyzeImported(SessionEntity s, Map<String, float[]> data, int fs) {
        Long id = s.getId();
        SessionRuntime rt = registry.offline(s);
        int n = data.values().iterator().next().length;
        int w = rt.getWindowSize();
        int step = rt.getStepSize();
        String status = "COMPLETED";
        int done = 0;
        try {
            List<WindowJob> batch = new ArrayList<>();
            int idx = 0;
            for (long start = 0; start + w <= n; start += step) {
                Map<String, float[]> win = new LinkedHashMap<>();
                for (Map.Entry<String, float[]> e : data.entrySet()) {
                    win.put(e.getKey(), Arrays.copyOfRange(e.getValue(), (int) start, (int) start + w));
                }
                double endSecond = (start + w) / (double) fs;
                batch.add(new WindowJob(idx, String.format("win-%06d", idx), start, w, fs, win, System.currentTimeMillis(), endSecond));
                idx++;
                if (batch.size() == BATCH) {
                    done += runBatch(rt, batch);
                    batch.clear();
                }
            }
            if (!batch.isEmpty()) {
                done += runBatch(rt, batch);
            }
        } catch (BizException e) {
            status = "FAILED";
            log.warn("[{}] import analysis aborted for session {} after {} windows: {}", e.getErrorCode().getCode(), id, done, e.getMessage());
        } catch (Exception e) {
            status = "FAILED";
            log.error("import analysis failed for session {}", id, e);
        }
        try {
            double duration = n / (double) fs;
            AnalysisSummaryVO summary = summaryService.summarize(summaryService.windows(id), duration);
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("sessionId", String.valueOf(id));
            meta.put("samplingRate", fs);
            meta.put("channels", new ArrayList<>(data.keySet()));
            meta.put("sampleCount", n);
            meta.put("dataDurationSeconds", duration);
            meta.put("sourceType", s.getSourceType());
            meta.put("imported", true);
            storage.finalizeSession(id, meta);
            AnalysisResultEntity last = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, id)
                    .orderByDesc(AnalysisResultEntity::getWindowIndex).last("LIMIT 1").one();
            sessionRepository.lambdaUpdate()
                    .set(SessionEntity::getStatus, SessionStatus.FINISHED.name())
                    .set(SessionEntity::getAnalysisStatus, status)
                    .set(SessionEntity::getEndTime, LocalDateTime.now(JacksonConfig.ZONE))
                    .set(SessionEntity::getSummaryJson, json.toJson(summary))
                    .set(last != null, SessionEntity::getLatestFatigueProbability, last == null ? null : last.getFatigueProbability())
                    .set(last != null && last.getRiskScore() != null, SessionEntity::getLatestRiskScore, last == null ? null : last.getRiskScore())
                    .set(last != null && last.getRiskLevel() != null, SessionEntity::getLatestRiskLevel, last == null ? null : last.getRiskLevel())
                    .eq(SessionEntity::getId, id).update();
            Map<String, Object> st = new LinkedHashMap<>();
            st.put("status", SessionStatus.FINISHED.name());
            st.put("analysisStatus", status);
            st.put("summary", summary);
            publisher.publishSessionStatus(id, st);
            log.info("Import analysis of session {} {}: {} windows", id, status, done);
        } catch (Exception e) {
            log.error("import finalization failed for session {}", id, e);
        }
    }

    private int runBatch(SessionRuntime rt, List<WindowJob> batch) {
        List<PredictRequest> reqs = batch.stream().map(j -> PredictRequest.builder()
                .sessionId(String.valueOf(rt.getSessionId())).windowId(j.windowId()).samplingRate(j.samplingRate())
                .channels(j.channels()).modelVersion(props.getAi().getModelVersion())
                .returnFeatures(true).returnExplainability(false).build()).toList();
        List<PredictResponse> results = aiClient.predictBatch(reqs);
        Map<String, PredictResponse> byId = new HashMap<>();
        for (int i = 0; i < results.size(); i++) {
            PredictResponse r = results.get(i);
            byId.put(r.getWindowId() != null ? r.getWindowId() : batch.get(Math.min(i, batch.size() - 1)).windowId(), r);
        }
        int n = 0;
        for (WindowJob j : batch) {
            PredictResponse r = byId.get(j.windowId());
            if (r != null) {
                pipeline.onResult(rt, j, r);
                n++;
            }
        }
        return n;
    }

    // ---------------------------------------------------------------- metadata & segment

    public EmgMetadataVO metadata(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        List<String> channels = SessionRuntimeRegistry.parseChannels(s.getChannels());
        long count = channels.isEmpty() ? 0 : storage.sampleCount(sessionId, channels.get(0));
        SessionRuntime rt = registry.get(sessionId);
        List<Map<String, Object>> files = new ArrayList<>();
        for (SignalStorage.StoredFile f : storage.files(sessionId, channels)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("channel", f.channel());
            m.put("path", f.path());
            files.add(m);
        }
        return EmgMetadataVO.builder()
                .samplingRate(s.getSamplingRate())
                .channels(channels)
                .sampleCount(count)
                .durationSeconds(Views.round(count / (double) s.getSamplingRate(), 3))
                .virtualDurationSeconds(Views.round(rt != null ? rt.elapsedSeconds() : s.getDurationSeconds(), 1))
                .storageType(s.getStorageType() == null ? storage.storageType() : s.getStorageType())
                .storageKey(s.getStorageKey())
                .files(files)
                .build();
    }

    public EmgSegmentVO segment(Long sessionId, long startMs, long durationMs, Integer downsample) {
        SessionEntity s = guard.session(sessionId);
        if (startMs < 0 || durationMs <= 0) {
            throw new BizException(ErrorCode.INVALID_PARAM, "startMs must be ≥ 0 and durationMs > 0");
        }
        long dur = Math.min(durationMs, 600_000);
        int fs = s.getSamplingRate();
        int factor = downsample == null || downsample < 1 ? 1 : downsample;
        long startSample = startMs * fs / 1000;
        int count = (int) (dur * fs / 1000);
        while (count / factor > 60_000) {
            factor++;
        }
        Map<String, float[]> channels = new LinkedHashMap<>();
        int actual = 0;
        for (String ch : SessionRuntimeRegistry.parseChannels(s.getChannels())) {
            float[] raw = storage.read(sessionId, ch, startSample, count);
            actual = raw.length;
            channels.put(ch, Signals.decimate(raw, factor));
        }
        return EmgSegmentVO.builder().startMs(startMs).durationMs(actual * 1000L / fs)
                .samplingRate(fs / (double) factor).downsample(factor).channels(channels).build();
    }
}
