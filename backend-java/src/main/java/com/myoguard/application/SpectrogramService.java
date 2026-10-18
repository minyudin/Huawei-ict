package com.myoguard.application;

import com.myoguard.application.realtime.SessionRuntimeRegistry;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.entity.SessionEntity;
import com.myoguard.integration.storage.SignalStorage;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Short-time Fourier spectrogram of the stored raw sEMG. Columns are spread evenly over the
 * requested time range; each column is a Welch average of {@link #SEGMENTS} Hann-windowed FFTs,
 * power-averaged across the selected channels.
 */
@Service
@RequiredArgsConstructor
public class SpectrogramService {
    private static final int SEGMENTS = 4;
    private static final double F_MIN = 10;
    private static final double F_MAX = 450;

    private final AccessGuard guard;
    private final SignalStorage storage;

    public Map<String, Object> compute(Long sessionId, String channel, Integer columns, Double fromSecond, Double toSecond) {
        SessionEntity s = guard.session(sessionId);
        List<String> all = SessionRuntimeRegistry.parseChannels(s.getChannels() == null ? "" : s.getChannels());
        List<String> use = channel == null || channel.isBlank() ? all : all.stream().filter(channel::equals).toList();
        if (use.isEmpty()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "unknown channel " + channel);
        }
        double fs = s.getSamplingRate() == null ? 1000 : s.getSamplingRate();
        // simulated sessions store samples in wall-clock time; the session clock runs timeScale faster
        double scale = s.getTimeScale() == null || s.getTimeScale() <= 0 ? 1 : s.getTimeScale();
        int nfft = fs >= 1500 ? 1024 : 512;
        int seg = nfft * SEGMENTS;

        long n = Long.MAX_VALUE;
        for (String c : use) n = Math.min(n, storage.sampleCount(sessionId, c));
        if (n == Long.MAX_VALUE || n < seg) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "原始信号太短，暂时无法计算时频图");
        }
        long from = fromSecond == null ? 0 : clamp((long) (fromSecond / scale * fs), 0, n - seg);
        long to = toSecond == null ? n : clamp((long) (toSecond / scale * fs), from + seg, n);
        long span = to - from;
        int cols = (int) Math.max(1, Math.min(columns == null ? 160 : clamp(columns, 20, 400), span / nfft));

        int binMin = (int) Math.ceil(F_MIN * nfft / fs);
        int binMax = (int) Math.min(nfft / 2, Math.floor(Math.min(F_MAX, fs / 2) * nfft / fs));
        int rows = binMax - binMin + 1;
        double[] hann = new double[nfft];
        for (int i = 0; i < nfft; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (nfft - 1));

        double[][] power = new double[cols][rows];
        double[] times = new double[cols];
        double[] mdf = new double[cols];
        double[] mnf = new double[cols];
        double[] re = new double[nfft];
        double[] im = new double[nfft];
        for (int col = 0; col < cols; col++) {
            long center = from + (long) ((col + 0.5) * span / cols);
            long start = clamp(center - seg / 2, from, to - seg);
            times[col] = round((start + seg / 2.0) / fs * scale, 2);
            double[] psd = power[col];
            for (String c : use) {
                float[] x = storage.read(sessionId, c, start, seg);
                for (int k = 0; k + 1 <= SEGMENTS && (k + 1) * nfft <= x.length; k++) {
                    double mean = 0;
                    for (int i = 0; i < nfft; i++) mean += x[k * nfft + i];
                    mean /= nfft;
                    for (int i = 0; i < nfft; i++) {
                        re[i] = (x[k * nfft + i] - mean) * hann[i];
                        im[i] = 0;
                    }
                    fft(re, im);
                    for (int b = 0; b < rows; b++) {
                        int j = binMin + b;
                        psd[b] += re[j] * re[j] + im[j] * im[j];
                    }
                }
            }
            double total = 0, moment = 0;
            for (int b = 0; b < rows; b++) {
                total += psd[b];
                moment += psd[b] * (binMin + b) * fs / nfft;
            }
            double half = total / 2, acc = 0;
            for (int b = 0; b < rows; b++) {
                acc += psd[b];
                if (acc >= half) {
                    mdf[col] = round((binMin + b) * fs / nfft, 1);
                    break;
                }
            }
            mnf[col] = total > 0 ? round(moment / total, 1) : 0;
            for (int b = 0; b < rows; b++) psd[b] = 10 * Math.log10(psd[b] + 1e-12);
        }

        double[] flat = Arrays.stream(power).flatMapToDouble(Arrays::stream).sorted().toArray();
        double lo = flat[(int) (flat.length * 0.05)];
        double hi = flat[Math.min(flat.length - 1, (int) (flat.length * 0.995))];
        List<double[]> out = new ArrayList<>(cols);
        for (double[] p : power) {
            double[] r = new double[rows];
            for (int b = 0; b < rows; b++) r[b] = round(p[b], 1);
            out.add(r);
        }
        double[] freqs = new double[rows];
        for (int b = 0; b < rows; b++) freqs[b] = round((binMin + b) * fs / nfft, 2);

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sessionId", String.valueOf(sessionId));
        m.put("channel", channel == null || channel.isBlank() ? null : channel);
        m.put("channels", all);
        m.put("samplingRate", fs);
        m.put("nfft", nfft);
        m.put("segmentsPerColumn", SEGMENTS);
        m.put("timeScale", scale);
        m.put("fromSecond", round(from / fs * scale, 2));
        m.put("toSecond", round(to / fs * scale, 2));
        m.put("times", times);
        m.put("freqs", freqs);
        m.put("power", out);
        m.put("minDb", round(lo, 1));
        m.put("maxDb", round(hi, 1));
        m.put("mdf", mdf);
        m.put("mnf", mnf);
        m.put("sourceType", s.getSourceType());
        return m;
    }

    private static void fft(double[] re, double[] im) {
        int n = re.length;
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                double t = re[i]; re[i] = re[j]; re[j] = t;
                t = im[i]; im[i] = im[j]; im[j] = t;
            }
        }
        for (int len = 2; len <= n; len <<= 1) {
            double ang = -2 * Math.PI / len;
            double wr = Math.cos(ang), wi = Math.sin(ang);
            for (int i = 0; i < n; i += len) {
                double cr = 1, ci = 0;
                for (int k = 0; k < len / 2; k++) {
                    int a = i + k, b = i + k + len / 2;
                    double xr = re[b] * cr - im[b] * ci;
                    double xi = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - xr; im[b] = im[a] - xi;
                    re[a] += xr; im[a] += xi;
                    double t = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr;
                    cr = t;
                }
            }
        }
    }

    private static long clamp(long v, long lo, long hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    private static double round(double v, int digits) {
        double f = Math.pow(10, digits);
        return Math.round(v * f) / f;
    }
}
