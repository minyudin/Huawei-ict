package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.application.support.Views;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.common.PageResult;
import com.myoguard.config.AsyncConfig;
import com.myoguard.config.JacksonConfig;
import com.myoguard.dto.DatasetRequest;
import com.myoguard.dto.EvaluateModelRequest;
import com.myoguard.dto.ExperimentRequest;
import com.myoguard.entity.*;
import com.myoguard.integration.ai.AiClient;
import com.myoguard.integration.ai.dto.AiDatasetInfo;
import com.myoguard.integration.ai.dto.EvaluateRequest;
import com.myoguard.repository.*;
import com.myoguard.security.CurrentUser;
import com.myoguard.vo.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Research center (contract section 18): experiments, feature queries, model evaluation (asynchronous
 * Python cross-validation, latest result stored per model), ablation proxy, datasets, overview.
 * Read-only use of core data; never modifies sessions or analysis results.
 */
@Slf4j
@Service
public class ResearchService {
    /** POST evaluate waits this long for the Python result before returning the RUNNING state. */
    private static final long EVALUATE_WAIT_MS = 170_000;
    private final AccessGuard guard;
    private final ExperimentRepository experimentRepository;
    private final SubjectRepository subjectRepository;
    private final SessionRepository sessionRepository;
    private final AnalysisResultRepository analysisRepository;
    private final ModelRepository modelRepository;
    private final DatasetRepository datasetRepository;
    private final ModelService modelService;
    private final SessionService sessionService;
    private final AiClient aiClient;
    private final JsonCodec json;
    private final TaskExecutor background;

    public ResearchService(AccessGuard guard, ExperimentRepository experimentRepository, SubjectRepository subjectRepository,
                           SessionRepository sessionRepository, AnalysisResultRepository analysisRepository,
                           ModelRepository modelRepository, DatasetRepository datasetRepository, ModelService modelService,
                           SessionService sessionService, AiClient aiClient, JsonCodec json,
                           @Qualifier(AsyncConfig.BACKGROUND) TaskExecutor background) {
        this.guard = guard;
        this.experimentRepository = experimentRepository;
        this.subjectRepository = subjectRepository;
        this.sessionRepository = sessionRepository;
        this.analysisRepository = analysisRepository;
        this.modelRepository = modelRepository;
        this.datasetRepository = datasetRepository;
        this.modelService = modelService;
        this.sessionService = sessionService;
        this.aiClient = aiClient;
        this.json = json;
        this.background = background;
    }

    /** An evaluation interrupted by a restart would otherwise stay RUNNING forever and block re-evaluation. */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void resetInterruptedEvaluations() {
        try {
            boolean changed = modelRepository.lambdaUpdate()
                    .set(ModelEntity::getEvaluationStatus, "FAILED")
                    .set(ModelEntity::getEvaluationError, "interrupted by a backend restart; trigger the evaluation again")
                    .eq(ModelEntity::getEvaluationStatus, "RUNNING").update();
            if (changed) {
                log.info("Reset model evaluations left RUNNING by a previous run");
            }
        } catch (Exception e) {
            log.warn("evaluation state recovery failed: {}", e.getMessage());
        }
    }

    // ---------------------------------------------------------------- experiments

    private ExperimentVO toVO(ExperimentEntity e) {
        return ExperimentVO.builder().experimentId(e.getId()).name(e.getName()).protocol(e.getProtocol())
                .description(e.getDescription()).datasetVersion(e.getDatasetVersion()).createdAt(e.getCreatedAt())
                .updatedAt(e.getUpdatedAt()).build();
    }

    private ExperimentEntity requireExperiment(Long id) {
        ExperimentEntity e = experimentRepository.getById(id);
        if (e == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "experiment " + id + " not found");
        }
        return e;
    }

    public PageResult<ExperimentVO> listExperiments(long page, long pageSize) {
        CurrentUser u = guard.requirePrivileged();
        Page<ExperimentEntity> p = experimentRepository.lambdaQuery().eq(!u.isAdmin(), ExperimentEntity::getCreatedBy, u.userId()).orderByDesc(ExperimentEntity::getCreatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, this::toVO);
    }

    public ExperimentVO createExperiment(ExperimentRequest req) {
        CurrentUser u = guard.requirePrivileged();
        ExperimentEntity e = new ExperimentEntity();
        e.setName(req.getName());
        e.setProtocol(req.getProtocol() == null ? "PROLONGED_SITTING" : req.getProtocol());
        e.setDescription(req.getDescription());
        e.setDatasetVersion(req.getDatasetVersion());
        e.setCreatedBy(u.userId());
        e.setDeleted(0);
        experimentRepository.save(e);
        return toVO(e);
    }

    public ExperimentVO updateExperiment(Long id, ExperimentRequest req) {
        guard.requirePrivileged();
        ExperimentEntity e = requireExperiment(id);
        guard.checkExperiment(e);
        e.setName(req.getName());
        if (req.getProtocol() != null) e.setProtocol(req.getProtocol());
        if (req.getDescription() != null) e.setDescription(req.getDescription());
        if (req.getDatasetVersion() != null) e.setDatasetVersion(req.getDatasetVersion());
        experimentRepository.updateById(e);
        return toVO(e);
    }

    public void deleteExperiment(Long id) {
        guard.requirePrivileged();
        guard.checkExperiment(requireExperiment(id));
        experimentRepository.removeById(id);
    }

    public ExperimentVO experimentDetail(Long id) {
        guard.requirePrivileged();
        ExperimentEntity e = requireExperiment(id);
        guard.checkExperiment(e);
        ExperimentVO vo = toVO(e);
        List<SubjectEntity> subjects = subjectRepository.lambdaQuery().eq(SubjectEntity::getExperimentId, id).list();
        vo.setSubjects(subjects.stream().map(SubjectService::toVO).toList());
        List<Long> subjectIds = subjects.stream().map(SubjectEntity::getId).toList();
        List<SessionEntity> sessions = sessionRepository.lambdaQuery()
                .and(w -> {
                    w.eq(SessionEntity::getExperimentId, id);
                    if (!subjectIds.isEmpty()) {
                        w.or().in(SessionEntity::getSubjectId, subjectIds);
                    }
                })
                .orderByDesc(SessionEntity::getCreatedAt).last("LIMIT 200").list();
        vo.setSessions(sessions.stream().map(sessionService::toVO).toList());
        List<ModelEntity> models = e.getDatasetVersion() == null ? modelRepository.list()
                : modelRepository.lambdaQuery().eq(ModelEntity::getDatasetVersion, e.getDatasetVersion()).list();
        vo.setModels(models.stream().map(modelService::toVO).toList());
        List<Map<String, Object>> evals = new ArrayList<>();
        for (ModelEntity m : models) {
            Map<String, Object> ev = json.fromJson(m.getEvaluationJson(), new TypeReference<Map<String, Object>>() {
            });
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("modelId", m.getId());
            row.put("version", m.getVersion());
            row.put("evaluationStatus", m.getEvaluationStatus() == null ? "NOT_EVALUATED" : m.getEvaluationStatus());
            if (ev != null) {
                for (String k : List.of("accuracy", "precision", "recall", "f1", "auc", "dataSource")) row.put(k, ev.get(k));
            }
            evals.add(row);
        }
        vo.setEvaluations(evals);
        return vo;
    }

    // ---------------------------------------------------------------- features (18.4)

    public List<AnalysisVO> features(Long sessionId, Long windowStart, Long windowEnd) {
        guard.requirePrivileged();
        guard.session(sessionId);
        List<AnalysisResultEntity> rows = analysisRepository.lambdaQuery().eq(AnalysisResultEntity::getSessionId, sessionId)
                .ge(windowStart != null, AnalysisResultEntity::getWindowStartMs, windowStart)
                .le(windowEnd != null, AnalysisResultEntity::getWindowEndMs, windowEnd)
                .orderByAsc(AnalysisResultEntity::getWindowIndex).last("LIMIT 20000").list();
        return rows.stream().map(a -> Views.analysis(a, null)).toList();

    }

    // ---------------------------------------------------------------- evaluation (18.5 / 18.5.1)

    public Map<String, Object> evaluation(Long modelId) {
        guard.requirePrivileged();
        ModelEntity m = modelService.require(modelId);
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> ev = json.fromJson(m.getEvaluationJson(), new TypeReference<Map<String, Object>>() {
        });
        if (ev != null) {
            out.putAll(ev);
        } else {
            out.putAll(modelService.metrics(m));
            out.putIfAbsent("dataSource", m.getDataSource());
        }
        out.put("modelId", m.getId());
        out.put("modelVersion", m.getVersion());
        out.put("status", m.getEvaluationStatus() == null ? "NOT_EVALUATED" : m.getEvaluationStatus());
        out.put("evaluatedAt", m.getEvaluatedAt());
        if (m.getEvaluationError() != null && "FAILED".equals(m.getEvaluationStatus())) {
            out.put("error", m.getEvaluationError());
        }
        return out;
    }

    public Map<String, Object> evaluate(Long modelId, EvaluateModelRequest req) {
        guard.requirePrivileged();
        ModelEntity m = modelService.require(modelId);
        if ("RUNNING".equals(m.getEvaluationStatus())) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "evaluation already running for " + m.getVersion());
        }
        int folds = req == null || req.getFolds() == null ? 5 : req.getFolds();
        boolean smote = req == null || req.getUseSmote() == null || req.getUseSmote();
        modelRepository.lambdaUpdate().set(ModelEntity::getEvaluationStatus, "RUNNING").set(ModelEntity::getEvaluationError, null)
                .eq(ModelEntity::getId, modelId).update();
        String version = m.getVersion();
        java.util.concurrent.CompletableFuture<Void> job =
                java.util.concurrent.CompletableFuture.runAsync(() -> runEvaluation(modelId, version, folds, smote), background);
        try {
            // wait for the result (cross-validation may take ~2 min); afterwards it keeps running in background
            job.get(EVALUATE_WAIT_MS, java.util.concurrent.TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.TimeoutException e) {
            log.info("Evaluation of {} still running after {} ms; poll GET /research/models/{}/evaluation", version, EVALUATE_WAIT_MS, modelId);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (java.util.concurrent.ExecutionException e) {
            log.warn("evaluation job error: {}", e.getMessage());
        }
        return evaluation(modelId);
    }

    @SuppressWarnings("unchecked")
    private void runEvaluation(Long modelId, String version, int folds, boolean smote) {
        try {
            Map<String, Object> r = aiClient.evaluate(EvaluateRequest.builder().modelVersion(version).folds(folds).useSmote(smote).build());
            Map<String, Object> stored = new LinkedHashMap<>(r);
            Object fs = r.get("folds");
            if (fs == null) fs = r.get("foldResults");
            if (fs instanceof List<?> list) {
                List<Map<String, Object>> foldRows = new ArrayList<>();
                for (Object o : list) {
                    if (o instanceof Map<?, ?> fm) {
                        Map<String, Object> row = new LinkedHashMap<>((Map<String, Object>) fm);
                        row.putIfAbsent("score", row.get("f1") != null ? row.get("f1") : row.get("accuracy"));
                        foldRows.add(row);
                    }
                }
                stored.put("folds", foldRows);
            }
            stored.put("useSmote", smote);
            stored.put("foldCount", folds);
            modelRepository.lambdaUpdate()
                    .set(ModelEntity::getEvaluationJson, json.toJson(stored))
                    .set(ModelEntity::getEvaluationStatus, "COMPLETED")
                    .set(ModelEntity::getEvaluatedAt, LocalDateTime.now(JacksonConfig.ZONE))
                    .eq(ModelEntity::getId, modelId).update();
            log.info("Evaluation of {} completed: accuracy={} f1={}", version, r.get("accuracy"), r.get("f1"));
        } catch (Exception e) {
            String msg = e.getMessage() == null ? e.toString() : e.getMessage();
            log.warn("Evaluation of {} failed: {}", version, msg);
            modelRepository.lambdaUpdate().set(ModelEntity::getEvaluationStatus, "FAILED")
                    .set(ModelEntity::getEvaluationError, msg.length() > 500 ? msg.substring(0, 500) : msg)
                    .eq(ModelEntity::getId, modelId).update();
        }
    }

    public Map<String, Object> ablation(Long modelId) {
        guard.requirePrivileged();
        ModelEntity m = modelService.require(modelId);
        Map<String, Object> r = new LinkedHashMap<>(aiClient.ablation(m.getVersion()));
        r.put("modelId", m.getId());
        r.put("modelVersion", m.getVersion());
        return r;
    }

    // ---------------------------------------------------------------- datasets (18.6)

    /** Upserts dataset metadata from Python; silently keeps DB rows when Python is down. */
    public void syncDatasets() {
        List<AiDatasetInfo> list;
        try {
            list = aiClient.datasets();
        } catch (BizException e) {
            log.debug("dataset sync skipped: {}", e.getMessage());
            return;
        }
        if (list == null) return;
        for (AiDatasetInfo d : list) {
            if (d.getDatasetVersion() == null) continue;
            DatasetEntity e = datasetRepository.lambdaQuery().eq(DatasetEntity::getDatasetVersion, d.getDatasetVersion()).one();
            boolean isNew = e == null;
            if (isNew) {
                e = new DatasetEntity();
                e.setDatasetVersion(d.getDatasetVersion());
                e.setName(d.getDatasetVersion());
                e.setSource("PYTHON");
            }
            e.setPath(d.getPath());
            e.setWindows(d.getWindows());
            e.setLabelDistributionJson(json.toJson(d.getLabelDistribution()));
            e.setSubjects(d.getSubjects());
            e.setDataSource(d.getDataSource());
            if (isNew) datasetRepository.save(e);
            else datasetRepository.updateById(e);
        }
    }

    private DatasetVO toVO(DatasetEntity d) {
        return DatasetVO.builder().datasetId(d.getId()).datasetVersion(d.getDatasetVersion()).name(d.getName()).path(d.getPath())
                .windows(d.getWindows()).labelDistribution(json.fromJson(d.getLabelDistributionJson(), new TypeReference<Map<String, Object>>() {
                })).subjects(d.getSubjects()).dataSource(d.getDataSource()).description(d.getDescription()).source(d.getSource())
                .createdAt(d.getCreatedAt()).build();
    }

    public List<DatasetVO> datasets() {
        guard.requirePrivileged();
        syncDatasets();
        return datasetRepository.lambdaQuery().orderByAsc(DatasetEntity::getCreatedAt).list().stream().map(this::toVO).toList();
    }

    public DatasetVO createDataset(DatasetRequest req) {
        guard.requirePrivileged();
        if (datasetRepository.lambdaQuery().eq(DatasetEntity::getDatasetVersion, req.getDatasetVersion()).count() > 0) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "datasetVersion already exists");
        }
        DatasetEntity d = new DatasetEntity();
        d.setDatasetVersion(req.getDatasetVersion());
        d.setName(req.getName() == null ? req.getDatasetVersion() : req.getName());
        d.setPath(req.getPath());
        d.setWindows(req.getWindows());
        d.setLabelDistributionJson(json.toJson(req.getLabelDistribution()));
        d.setSubjects(req.getSubjects());
        d.setDataSource(req.getDataSource() == null ? "SIMULATED" : req.getDataSource());
        d.setDescription(req.getDescription());
        d.setSource("MANUAL");
        datasetRepository.save(d);
        return toVO(d);
    }

    public DatasetVO dataset(Long id) {
        guard.requirePrivileged();
        DatasetEntity d = datasetRepository.getById(id);
        if (d == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "dataset " + id + " not found");
        }
        return toVO(d);
    }

    // ---------------------------------------------------------------- overview

    public Map<String, Object> overview() {
        guard.requirePrivileged();
        Map<String, Long> labels = analysisRepository.labelDistribution();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("subjects", subjectRepository.count());
        out.put("experiments", experimentRepository.count());
        out.put("sessions", sessionRepository.count());
        out.put("finishedSessions", sessionRepository.lambdaQuery().eq(SessionEntity::getStatus, "FINISHED").count());
        Map<String, Object> bySource = new LinkedHashMap<>();
        for (String st : List.of("DEVICE", "SIMULATION", "FILE_IMPORT", "REPLAY")) {
            bySource.put(st, sessionRepository.lambdaQuery().eq(SessionEntity::getSourceType, st).count());
        }
        out.put("sessionsBySource", bySource);
        out.put("analysisWindows", labels.values().stream().mapToLong(Long::longValue).sum());
        Map<String, Object> dist = new LinkedHashMap<>();
        dist.put("NORMAL", labels.getOrDefault("NORMAL", 0L));
        dist.put("FATIGUE", labels.getOrDefault("FATIGUE", 0L));
        labels.forEach((k, v) -> dist.putIfAbsent(k, v));
        out.put("labelDistribution", dist);
        out.put("lowConfidenceWindows", analysisRepository.countLowConfidence());
        out.put("models", modelRepository.count());
        out.put("datasets", datasetRepository.count());
        out.put("productionModel", modelService.productionVersion());
        out.put("dataSourceNote", "模型精度指标需标注数据来源（SIMULATED / REAL），仿真数据上的精度不代表论文复现精度");
        return out;
    }
}
