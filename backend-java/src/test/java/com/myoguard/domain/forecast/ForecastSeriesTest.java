package com.myoguard.domain.forecast;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class ForecastSeriesTest {
    private static ForecastSeries.Window w(double t, Double risk) {
        Double[] v = new Double[ForecastSeries.COLUMNS.size()];
        Arrays.fill(v, 1.0);
        v[ForecastSeries.targetIndex()] = risk;
        return new ForecastSeries.Window(t, v);
    }

    @Test
    void resampleCarriesLastObservationOntoGrid() {
        List<ForecastSeries.Row> rows = ForecastSeries.resample(List.of(w(5, 10.0), w(29, 20.0), w(61, null), w(95, 40.0)), 30);
        assertEquals(List.of(30.0, 60.0, 90.0), rows.stream().map(ForecastSeries.Row::elapsedSecond).toList());
        int ti = ForecastSeries.targetIndex();
        assertEquals(20.0, rows.get(0).values()[ti]);
        assertEquals(20.0, rows.get(1).values()[ti]);
        assertEquals(20.0, rows.get(2).values()[ti]);
    }

    @Test
    void skipsGridPointsUntilEveryColumnSeen() {
        Double[] partial = new Double[ForecastSeries.COLUMNS.size()];
        partial[0] = 1.0;
        List<ForecastSeries.Row> rows = ForecastSeries.resample(List.of(new ForecastSeries.Window(10, partial), w(40, 5.0), w(70, 6.0)), 30);
        assertEquals(List.of(60.0), rows.stream().map(ForecastSeries.Row::elapsedSecond).toList());
    }

    @Test
    void minutesUntilFirstCrossing() {
        assertEquals(1.5, ForecastSeries.minutesUntil(List.of(50.0, 55.0, 61.0, 70.0), 61, 30));
        assertNull(ForecastSeries.minutesUntil(List.of(50.0, 55.0), 61, 30));
    }
}
