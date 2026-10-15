package com.myoguard.repository.impl;

import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.myoguard.entity.AnalysisResultEntity;
import com.myoguard.repository.AnalysisResultRepository;
import com.myoguard.repository.mapper.AnalysisResultMapper;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Repository
public class AnalysisResultRepositoryImpl extends ServiceImpl<AnalysisResultMapper, AnalysisResultEntity> implements AnalysisResultRepository {

    @Override
    public Map<Long, SessionStats> sessionStats(List<Long> sessionIds) {
        Map<Long, SessionStats> out = new HashMap<>();
        if (sessionIds == null || sessionIds.isEmpty()) {
            return out;
        }
        for (Map<String, Object> row : baseMapper.sessionStats(sessionIds)) {
            Long id = ((Number) get(row, "sessionId")).longValue();
            out.put(id, new SessionStats(id, num(get(row, "windows")) == null ? 0 : num(get(row, "windows")).longValue(),
                    num(get(row, "avgRisk")), num(get(row, "maxRisk")), num(get(row, "avgP")), num(get(row, "maxP"))));
        }
        return out;
    }

    @Override
    public Map<String, Long> labelDistribution() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (Map<String, Object> row : baseMapper.labelDistribution()) {
            Object label = get(row, "label");
            Double c = num(get(row, "cnt"));
            out.put(label == null ? "UNKNOWN" : label.toString(), c == null ? 0 : c.longValue());
        }
        return out;
    }

    @Override
    public long countLowConfidence() {
        return baseMapper.countLowConfidence();
    }

    /** Column aliases may come back with different casing depending on the driver. */
    private static Object get(Map<String, Object> row, String key) {
        if (row.containsKey(key)) return row.get(key);
        for (Map.Entry<String, Object> e : row.entrySet()) {
            if (e.getKey().equalsIgnoreCase(key)) return e.getValue();
        }
        return null;
    }

    private static Double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : null;
    }
}