package com.myoguard.repository;

import com.baomidou.mybatisplus.extension.service.IService;
import com.myoguard.entity.AnalysisResultEntity;

import java.util.List;
import java.util.Map;

/** Persistence port for {@link AnalysisResultEntity}; implemented with MyBatis-Plus. */
public interface AnalysisResultRepository extends IService<AnalysisResultEntity> {

    /** Aggregates of good-quality windows per session. */
    record SessionStats(Long sessionId, long windows, Double avgRisk, Double maxRisk, Double avgProbability, Double maxProbability) {
    }

    Map<Long, SessionStats> sessionStats(List<Long> sessionIds);

    /** label → window count over all sessions. */
    Map<String, Long> labelDistribution();

    long countLowConfidence();
}