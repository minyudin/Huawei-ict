package com.myoguard.application;

import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.JsonCodec;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.SessionStatus;
import com.myoguard.domain.forecast.ForecastSeries;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.integration.forecast.PanguForecastClient;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.SessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * "Minutes until high risk" from a deployed Pangu-Predict-Reg-TS service, plus the training CSV export.
 * The forecast is only returned when the service is configured AND a held-out MAE within the limit has been
 * recorded in config (myoguard.forecast.mae-minutes); otherwise the UI shows nothing. See
 * docs/MyoGuard_盘古预测接入说明.md.
 */
@Service
@RequiredArgsConstructor
public class ForecastService {
    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final AccessGuard guard;
    private final AnalysisResultRepository analysisRepository;
    private final SessionRepository sessionRepository;
    private final PanguForecastClient client;
    private final MyoGuardProperties props;
    private final JsonCodec json;
    private final Map<Long, Map<String, Object>> cache = new ConcurrentHashMap<>();

    public boolean isEnabled() {
        return props.getForecast().isEnabled() && client.isConfigured();
    }

    public boolean isValidated() {
        MyoGuardProperties.Forecast f = props.getForecast();
        return f.getMaeMinutes() != null && f.getMaeMinutes() <= f.getMaxMaeMinutes();
    }

    public Map<String, Object> forecast(Long sessionId) {
        SessionEntity s = guard.session(sessionId);
        MyoGuardProperties.Forecast f = props.getForecast();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("provider", "PANGU_PREDICT");
        out.put("model", f.getModelName());
        out.put("stepSeconds", f.getStepSeconds());
        out.put("horizonMinutes", f.getPredictionLen() * f.getStepSeconds() / 60.0);
        out.put("maeMinutes", f.getMaeMinutes());
        out.put("sourceType", s.getSourceType());
        if (!isEnabled()) return unavailable(out, "DISABLED");
        if (!isValidated()) return unavailable(out, "NOT_VALIDATED");

        List<ForecastSeries.Row> rows = rows(sessionId);
        if (rows.size() < f.getContextLen()) {
            out.put("needMinutes", (f.getContextLen() - rows.size()) * f.getStepSeconds() / 60.0);
            return unavailable(out, "INSUFFICIENT_HISTORY");
        }
        ForecastSeries.Row last = rows.get(rows.size() - 1);
        Map<String, Object> hit = cache.get(sessionId);
        if (hit != null && Double.valueOf(last.elapsedSecond()).equals(hit.get("basedOnElapsedSecond"))) {
            return hit;
        }
        int ti = ForecastSeries.targetIndex();
        out.put("basedOnElapsedSecond", last.elapsedSecond());
        out.put("currentRiskScore", last.values()[ti]);
        if (last.values()[ti] >= f.getHighThreshold()) {
            return remember(sessionId, unavailable(out, "ALREADY_HIGH"));
        }
        Map<String, List<Double>> context = new LinkedHashMap<>();
        List<ForecastSeries.Row> tail = rows.subList(rows.size() - f.getContextLen(), rows.size());
        for (int c = 0; c < ForecastSeries.COLUMNS.size(); c++) {
            List<Double> col = new ArrayList<>(tail.size());
            for (ForecastSeries.Row r : tail) col.add(r.values()[c]);
            context.put(ForecastSeries.COLUMNS.get(c), col);
        }
        List<Double> pred;
        try {
            pred = client.predict(context, ForecastSeries.TARGET);
        } catch (BizException e) {
            out.put("message", e.getMessage());
            return unavailable(out, "SERVICE_ERROR");
        }
        Double minutes = ForecastSeries.minutesUntil(pred, f.getHighThreshold(), f.getStepSeconds());
        out.put("available", true);
        out.put("minutesToHigh", minutes == null ? null : Math.round(minutes * 10) / 10.0);
        out.put("beyondHorizon", minutes == null);
        out.put("predicted", pred);
        out.put("generatedAt", System.currentTimeMillis());
        return remember(sessionId, out);
    }

    /** Training CSV for ModelArts Studio: session_id (标识列), ts, features, risk_score (target, last column). */
    public String exportCsv(String sourceType) {
        guard.requirePrivileged();
        double step = props.getForecast().getStepSeconds();
        List<SessionEntity> sessions = sessionRepository.lambdaQuery()
                .eq(SessionEntity::getStatus, SessionStatus.FINISHED.name())
                .eq(sourceType != null && !sourceType.isBlank(), SessionEntity::getSourceType, sourceType)
                .orderByAsc(SessionEntity::getCreatedAt).list();
        StringBuilder sb = new StringBuilder("session_id,ts,").append(String.join(",", ForecastSeries.COLUMNS)).append('\n');
        for (SessionEntity s : sessions) {
            LocalDateTime t0 = s.getStartTime() != null ? s.getStartTime() : s.getCreatedAt();
            for (ForecastSeries.Row r : rows(s.getId())) {
                sb.append(s.getId()).append(',').append(t0.plusNanos((long) (r.elapsedSecond() * 1e9)).format(TS));
                for (double v : r.values()) sb.append(',').append(fmt(v));
                sb.append('\n');
            }
        }
        return sb.toString();
    }

    List<ForecastSeries.Row> rows(Long sessionId) {
        List<AnalysisResultEntity> all = analysisRepository.lambdaQuery()
                .select(AnalysisResultEntity::getElapsedSecond, AnalysisResultEntity::getMdf, AnalysisResultEntity::getPsa5to10,
                        AnalysisResultEntity::getMultiPeakRatio, AnalysisResultEntity::getFatigueProbability,
                        AnalysisResultEntity::getRiskScore, AnalysisResultEntity::getRiskFactorsJson)
                .eq(AnalysisResultEntity::getSessionId, sessionId)
                .isNotNull(AnalysisResultEntity::getRiskScore)
                .orderByAsc(AnalysisResultEntity::getWindowIndex).list();
        List<ForecastSeries.Window> windows = new ArrayList<>(all.size());
        for (AnalysisResultEntity a : all) {
            if (a.getElapsedSecond() == null) continue;
            Map<String, Double> factors = factors(a.getRiskFactorsJson());
            windows.add(new ForecastSeries.Window(a.getElapsedSecond(), new Double[]{
                    factors.get("SITTING_DURATION"), a.getMdf(), a.getPsa5to10(), a.getMultiPeakRatio(),
                    a.getFatigueProbability(), factors.getOrDefault("BASELINE_DEVIATION", 0.0), a.getRiskScore()}));
        }
        windows.sort((x, y) -> Double.compare(x.elapsedSecond(), y.elapsedSecond()));
        return ForecastSeries.resample(windows, props.getForecast().getStepSeconds());
    }

    private Map<String, Double> factors(String raw) {
        Map<String, Double> m = new LinkedHashMap<>();
        List<Map<String, Object>> list = json.fromJson(raw, new TypeReference<List<Map<String, Object>>>() {
        });
        if (list == null) return m;
        for (Map<String, Object> f : list) {
            if (f.get("name") != null && f.get("value") instanceof Number n) m.put(String.valueOf(f.get("name")), n.doubleValue());
        }
        return m;
    }

    private static Map<String, Object> unavailable(Map<String, Object> out, String reason) {
        out.put("available", false);
        out.put("reason", reason);
        return out;
    }

    private Map<String, Object> remember(Long sessionId, Map<String, Object> out) {
        cache.put(sessionId, out);
        return out;
    }

    private static String fmt(double v) {
        return new java.math.BigDecimal(v).round(new java.math.MathContext(6)).stripTrailingZeros().toPlainString();
    }
}
