package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.common.PageResult;
import com.myoguard.config.JacksonConfig;
import com.myoguard.dto.ModelRegisterRequest;
import com.myoguard.entity.ModelEntity;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.AiModelInfo;
import com.myoguard.repository.ModelRepository;
import com.myoguard.vo.ModelVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Model center (contract section 19). Java only keeps model metadata and the production flag; actual
 * loading happens in Python (POST /internal/v1/models/load). The registry is synchronised from Python's
 * GET /internal/v1/models on startup and on demand; if Python is down existing rows are kept.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ModelService {
    private final ModelRepository modelRepository;
    private final AiClient aiClient;
    private final AccessGuard guard;
    private final JsonCodec json;

    // ---------------------------------------------------------------- sync

    /** @return number of models received from Python, or -1 when Python is unavailable */
    public synchronized int syncFromPython() {
        List<AiModelInfo> models;
        try {
            models = aiClient.listModels();
        } catch (BizException e) {
            log.warn("[{}] model registry sync skipped (Python AI unavailable): {}", e.getErrorCode().getCode(), e.getMessage());
            return -1;
        }
        if (models == null) {
            return 0;
        }
        String productionVersion = models.stream().filter(m -> Boolean.TRUE.equals(m.getProduction()))
                .map(AiModelInfo::getVersion).findFirst().orElse(null);
        for (AiModelInfo m : models) {
            if (m.getVersion() == null) continue;
            ModelEntity e = byVersion(m.getVersion());
            boolean isNew = e == null;
            if (isNew) {
                e = new ModelEntity();
                e.setVersion(m.getVersion());
                e.setSource("PYTHON");
                e.setStatus("READY");
                e.setProduction(false);
            }
            if (m.getName() != null) e.setName(m.getName());
            if (m.getFramework() != null) e.setFramework(m.getFramework());
            if (m.getArchitecture() != null) e.setArchitecture(m.getArchitecture());
            if (m.getTask() != null) e.setTask(m.getTask());
            if (m.getModelPath() != null) e.setModelPath(m.getModelPath());
            if (m.getDatasetVersion() != null) e.setDatasetVersion(m.getDatasetVersion());
            if (m.getDataSource() != null) e.setDataSource(m.getDataSource());
            if (m.getMetrics() != null) e.setMetricsJson(json.toJson(m.getMetrics()));
            if (m.getTrainedAt() != null) e.setTrainedAt(String.valueOf(m.getTrainedAt()));
            if (isNew) modelRepository.save(e);
            else modelRepository.updateById(e);
        }
        if (productionVersion != null) {
            ModelEntity prod = byVersion(productionVersion);
            if (prod != null && !Boolean.TRUE.equals(prod.getProduction())) {
                markProduction(prod, currentProduction());
            }
        }
        log.info("Model registry synced from Python: {} model(s), production={}", models.size(), productionVersion);
        return models.size();
    }

    public Map<String, Object> syncOnDemand() {
        guard.requireAdmin();
        int n = syncFromPython();
        if (n < 0) {
            throw new BizException(ErrorCode.AI_SERVICE_UNAVAILABLE, "Python AI unavailable; registry unchanged");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("synced", n);
        out.put("productionModel", productionVersion());
        return out;
    }

    // ---------------------------------------------------------------- queries

    public ModelEntity byVersion(String version) {
        return modelRepository.lambdaQuery().eq(ModelEntity::getVersion, version).one();
    }

    public ModelEntity currentProduction() {
        return modelRepository.lambdaQuery().eq(ModelEntity::getProduction, true).last("LIMIT 1").one();
    }

    public String productionVersion() {
        ModelEntity m = currentProduction();
        return m == null ? null : m.getVersion();
    }

    public ModelEntity require(Long id) {
        ModelEntity m = modelRepository.getById(id);
        if (m == null) {
            throw new BizException(ErrorCode.MODEL_NOT_FOUND, "model " + id + " not found");
        }
        return m;
    }

    public Map<String, Object> metrics(ModelEntity m) {
        Map<String, Object> metrics = json.fromJson(m.getMetricsJson(), new TypeReference<Map<String, Object>>() {
        });
        return metrics == null ? new LinkedHashMap<>() : metrics;
    }

    public ModelVO toVO(ModelEntity m) {
        return ModelVO.builder().modelId(m.getId()).version(m.getVersion()).name(m.getName()).framework(m.getFramework())
                .architecture(m.getArchitecture()).task(m.getTask()).modelPath(m.getModelPath()).datasetVersion(m.getDatasetVersion())
                .dataSource(m.getDataSource()).metrics(metrics(m)).trainedAt(m.getTrainedAt())
                .production(Boolean.TRUE.equals(m.getProduction())).status(m.getStatus()).source(m.getSource())
                .evaluationStatus(m.getEvaluationStatus()).evaluatedAt(m.getEvaluatedAt()).productionSince(m.getProductionSince())
                .previousModelId(m.getPreviousModelId()).createdAt(m.getCreatedAt()).build();
    }

    public PageResult<ModelVO> list(long page, long pageSize) {
        guard.user();
        Page<ModelEntity> p = modelRepository.lambdaQuery().orderByDesc(ModelEntity::getProduction).orderByAsc(ModelEntity::getCreatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, this::toVO);
    }

    public ModelVO detail(Long id) {
        guard.user();
        ModelEntity m = require(id);
        ModelVO vo = toVO(m);
        try {
            vo.setRuntimeInfo(aiClient.model(m.getVersion()));
        } catch (BizException e) {
            Map<String, Object> info = new LinkedHashMap<>();
            info.put("available", false);
            info.put("message", e.getMessage());
            vo.setRuntimeInfo(info);
        }
        return vo;
    }

    // ---------------------------------------------------------------- mutations

    public ModelVO register(ModelRegisterRequest req) {
        guard.requirePrivileged();
        if (byVersion(req.getVersion()) != null) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "model version already registered");
        }
        ModelEntity m = new ModelEntity();
        m.setVersion(req.getVersion());
        m.setName(req.getName());
        m.setFramework(req.getFramework());
        m.setArchitecture(req.getArchitecture());
        m.setTask(req.getTask() == null ? "FATIGUE_BINARY_CLASSIFICATION" : req.getTask());
        m.setModelPath(req.getModelPath());
        m.setDatasetVersion(req.getDatasetVersion());
        m.setDataSource(req.getDataSource() == null ? "SIMULATED" : req.getDataSource());
        m.setMetricsJson(json.toJson(req.getMetrics() == null ? Map.of() : req.getMetrics()));
        m.setProduction(false);
        m.setStatus("REGISTERED");
        m.setSource("MANUAL");
        modelRepository.save(m);
        return toVO(m);
    }

    /** Loads the model in Python first; only on success the production flag is switched. */
    public synchronized ModelVO setProduction(Long id) {
        guard.audit(guard.requireAdmin(), "SET_PRODUCTION", "MODEL", id);
        ModelEntity target = require(id);
        ModelEntity current = currentProduction();
        if (current != null && current.getId().equals(target.getId())) {
            return toVO(target);
        }
        aiClient.loadModel(target.getVersion(), target.getModelPath());
        markProduction(target, current);
        return toVO(modelRepository.getById(id));
    }

    /**
     * Rollback. If the given model is the current production model, production goes back to the model
     * that was production before it; otherwise the given model itself becomes production again.
     */
    public synchronized ModelVO rollback(Long id) {
        guard.audit(guard.requireAdmin(), "ROLLBACK", "MODEL", id);
        ModelEntity m = require(id);
        ModelEntity current = currentProduction();
        ModelEntity target;
        if (Boolean.TRUE.equals(m.getProduction())) {
            if (m.getPreviousModelId() == null) {
                throw new BizException(ErrorCode.RESOURCE_CONFLICT, "no previous production model recorded for " + m.getVersion());
            }
            target = require(m.getPreviousModelId());
        } else {
            target = m;
        }
        aiClient.loadModel(target.getVersion(), target.getModelPath());
        markProduction(target, current);
        return toVO(modelRepository.getById(target.getId()));
    }

    private void markProduction(ModelEntity target, ModelEntity current) {
        modelRepository.lambdaUpdate().set(ModelEntity::getProduction, false).eq(ModelEntity::getProduction, true).update();
        modelRepository.lambdaUpdate()
                .set(ModelEntity::getProduction, true)
                .set(ModelEntity::getProductionSince, LocalDateTime.now(JacksonConfig.ZONE))
                .set(current != null && !current.getId().equals(target.getId()), ModelEntity::getPreviousModelId,
                        current == null ? null : current.getId())
                .set(ModelEntity::getStatus, "PRODUCTION")
                .eq(ModelEntity::getId, target.getId()).update();
        if (current != null && !current.getId().equals(target.getId())) {
            modelRepository.lambdaUpdate().set(ModelEntity::getStatus, "READY").eq(ModelEntity::getId, current.getId()).update();
        }
        log.info("Production model: {} (previous {})", target.getVersion(), current == null ? "-" : current.getVersion());
    }

    public List<Map<String, Object>> compare(List<Long> ids) {
        guard.user();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Long id : ids) {
            ModelEntity m = require(id);
            Map<String, Object> metrics = metrics(m);
            Map<String, Object> eval = json.fromJson(m.getEvaluationJson(), new TypeReference<Map<String, Object>>() {
            });
            Map<String, Object> src = eval != null && eval.get("accuracy") != null ? eval : metrics;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("modelId", m.getId());
            row.put("version", m.getVersion());
            row.put("name", m.getName());
            row.put("framework", m.getFramework());
            row.put("production", Boolean.TRUE.equals(m.getProduction()));
            row.put("dataSource", src.getOrDefault("dataSource", m.getDataSource()));
            for (String k : List.of("accuracy", "f1", "precision", "recall", "auc")) {
                row.put(k, src.get(k));
            }
            row.put("metricsSource", src == eval ? "EVALUATION" : "REGISTRY");
            out.add(row);
        }
        return out;
    }
}
