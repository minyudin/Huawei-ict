package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.integration.storage.SignalStorage;
import com.myoguard.repository.AnalysisResultRepository;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.List;

/** CSV downloads of a session: per-window features / predictions, and the stored raw sEMG samples. */
@Service
@RequiredArgsConstructor
public class ExportService {
    private static final int CHUNK = 10_000;
    private static final String WINDOW_HEADER = "window_index,elapsed_second,window_start_ms,window_end_ms,source_type,model_version,"
            + "label,fatigue_probability,confidence,rms,mav,wl,zc,mdf,mnf,peak_count,multi_peak_ratio,psa_5_10,"
            + "rms_left,rms_right,mdf_left,mdf_right,symmetry_index,correlation,sqi,low_confidence,risk_score,risk_level,stage";

    private final AccessGuard guard;
    private final AnalysisResultRepository analysisRepository;
    private final SignalStorage storage;

    public void windowsCsv(Long sessionId, HttpServletResponse res) throws IOException {
        SessionEntity s = guard.session(sessionId);
        List<AnalysisResultEntity> rows = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .orderByAsc(AnalysisResultEntity::getWindowIndex).list();
        if (rows.isEmpty()) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "这次会话还没有分析窗口");
        }
        try (Writer out = open(res, "session-" + sessionId + "-windows.csv")) {
            out.write(WINDOW_HEADER);
            out.write('\n');
            for (AnalysisResultEntity a : rows) {
                Object[] v = {a.getWindowIndex(), a.getElapsedSecond(), a.getWindowStartMs(), a.getWindowEndMs(), s.getSourceType(),
                        a.getModelVersion(), a.getLabel(), a.getFatigueProbability(), a.getConfidence(), a.getRms(), a.getMav(),
                        a.getWl(), a.getZc(), a.getMdf(), a.getMnf(), a.getPeakCount(), a.getMultiPeakRatio(), a.getPsa5to10(),
                        a.getRmsLeft(), a.getRmsRight(), a.getMdfLeft(), a.getMdfRight(), a.getSymmetryIndex(), a.getCorrelation(),
                        a.getSqi(), a.getLowConfidence(), a.getRiskScore(), a.getRiskLevel(), a.getStage()};
                for (int i = 0; i < v.length; i++) {
                    if (i > 0) out.write(',');
                    if (v[i] != null) out.write(String.valueOf(v[i]));
                }
                out.write('\n');
            }
        }
    }

    /** {@code downsample} k > 1 averages every k samples (block mean, a crude low-pass) to keep long sessions downloadable. */
    public void rawCsv(Long sessionId, Integer downsample, HttpServletResponse res) throws IOException {
        int k = downsample == null || downsample < 1 ? 1 : Math.min(downsample, 1000);
        SessionEntity s = guard.session(sessionId);
        List<String> channels = SessionRuntimeRegistry.parseChannels(s.getChannels() == null ? "" : s.getChannels());
        long n = Long.MAX_VALUE;
        for (String c : channels) {
            n = Math.min(n, storage.sampleCount(sessionId, c));
        }
        if (channels.isEmpty() || n <= 0 || n == Long.MAX_VALUE) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "这次会话没有保存原始信号");
        }
        double fs = s.getSamplingRate();
        try (Writer out = open(res, "session-" + sessionId + "-raw" + (k > 1 ? "-ds" + k : "") + ".csv")) {
            out.write("time_s," + String.join(",", channels));
            out.write('\n');
            int chunk = CHUNK * k;
            for (long start = 0; start < n; start += chunk) {
                int count = (int) Math.min(chunk, n - start);
                float[][] data = new float[channels.size()][];
                for (int c = 0; c < channels.size(); c++) {
                    data[c] = storage.read(sessionId, channels.get(c), start, count);
                }
                int len = count;
                for (float[] d : data) len = Math.min(len, d.length);
                for (int i = 0; i + k <= len || (i < len && k == 1); i += k) {
                    out.write(Double.toString(Math.round((start + i) / fs * 1e6) / 1e6));
                    for (float[] d : data) {
                        float v = d[i];
                        if (k > 1) {
                            double sum = 0;
                            for (int j = i; j < i + k; j++) sum += d[j];
                            v = (float) (sum / k);
                        }
                        out.write(',');
                        out.write(Float.toString(v));
                    }
                    out.write('\n');
                }
            }
        }
    }

    private static Writer open(HttpServletResponse res, String filename) throws IOException {
        res.setContentType("text/csv;charset=UTF-8");
        res.setHeader("Content-Disposition", "attachment; filename=\"" + filename + "\"");
        res.setHeader("Cache-Control", "no-store");
        return new BufferedWriter(new OutputStreamWriter(res.getOutputStream(), StandardCharsets.UTF_8), 1 << 16);
    }
}
