package com.myoguard.domain.forecast;

import java.util.ArrayList;
import java.util.List;

/**
 * Per-session feature series for the Pangu time-series forecast. The same code builds the training CSV
 * (research export) and the online inference context, so column names and resampling always match.
 * Windows are resampled onto a fixed grid of {@code stepSeconds} session seconds (last observation carried forward).
 */
public final class ForecastSeries {
    /** Feature columns in CSV order; the target {@link #TARGET} is the last column. Names follow the Pangu column rules. */
    public static final List<String> COLUMNS = List.of("sit_min", "mdf", "psa5to10", "mpr", "fatigue_p", "base_dev", "risk_score");
    public static final String TARGET = "risk_score";

    /** One analysis window; {@code values} are aligned with {@link #COLUMNS}, null = not measured. */
    public record Window(double elapsedSecond, Double[] values) {
    }

    /** One grid point; {@code values} aligned with {@link #COLUMNS}, all non-null. */
    public record Row(double elapsedSecond, double[] values) {
    }

    private ForecastSeries() {
    }

    /** Windows must be sorted by elapsed time. Grid points before every column has been observed once are skipped. */
    public static List<Row> resample(List<Window> windows, double stepSeconds) {
        List<Row> out = new ArrayList<>();
        if (windows.isEmpty() || stepSeconds <= 0) {
            return out;
        }
        Double[] last = new Double[COLUMNS.size()];
        int i = 0;
        double end = windows.get(windows.size() - 1).elapsedSecond();
        for (double t = Math.ceil(windows.get(0).elapsedSecond() / stepSeconds) * stepSeconds; t <= end + 1e-9; t += stepSeconds) {
            while (i < windows.size() && windows.get(i).elapsedSecond() <= t + 1e-9) {
                Double[] v = windows.get(i).values();
                for (int c = 0; c < last.length; c++) {
                    if (v[c] != null && Double.isFinite(v[c])) last[c] = v[c];
                }
                i++;
            }
            double[] row = new double[last.length];
            boolean complete = true;
            for (int c = 0; c < last.length; c++) {
                if (last[c] == null) {
                    complete = false;
                    break;
                }
                row[c] = last[c];
            }
            if (complete) out.add(new Row(t, row));
        }
        return out;
    }

    public static int targetIndex() {
        return COLUMNS.indexOf(TARGET);
    }

    /**
     * Minutes from the last context point until the predicted target first reaches {@code threshold};
     * prediction[k] is the value at (k+1) steps ahead. Null when the whole horizon stays below it.
     */
    public static Double minutesUntil(List<Double> prediction, double threshold, double stepSeconds) {
        for (int k = 0; k < prediction.size(); k++) {
            Double p = prediction.get(k);
            if (p != null && p >= threshold) {
                return (k + 1) * stepSeconds / 60.0;
            }
        }
        return null;
    }
}
