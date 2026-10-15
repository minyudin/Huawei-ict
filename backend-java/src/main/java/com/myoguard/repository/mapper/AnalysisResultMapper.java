package com.myoguard.repository.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.myoguard.entity.AnalysisResultEntity;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

public interface AnalysisResultMapper extends BaseMapper<AnalysisResultEntity> {

    @Select("<script>SELECT session_id AS sessionId, COUNT(*) AS windows, AVG(risk_score) AS avgRisk, "
            + "MAX(risk_score) AS maxRisk, AVG(fatigue_probability) AS avgP, MAX(fatigue_probability) AS maxP "
            + "FROM analysis_result WHERE (low_confidence = 0 OR low_confidence IS NULL) AND session_id IN "
            + "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach> "
            + "GROUP BY session_id</script>")
    List<Map<String, Object>> sessionStats(@Param("ids") List<Long> sessionIds);

    @Select("SELECT label AS label, COUNT(*) AS cnt FROM analysis_result GROUP BY label")
    List<Map<String, Object>> labelDistribution();

    @Select("SELECT COUNT(*) FROM analysis_result WHERE low_confidence = 1")
    long countLowConfidence();
}