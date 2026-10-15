package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.PageResult;
import com.myoguard.dto.SubjectRequest;
import com.myoguard.entity.SubjectEntity;
import com.myoguard.repository.SubjectRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.vo.SubjectVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Research subjects (contract section 6); RESEARCHER / ADMIN only. */
@Service
@RequiredArgsConstructor
public class SubjectService {
    private final SubjectRepository subjectRepository;
    private final AccessGuard guard;

    public static SubjectVO toVO(SubjectEntity s) {
        return SubjectVO.builder().subjectId(s.getId()).subjectCode(s.getSubjectCode()).gender(s.getGender()).age(s.getAge())
                .heightCm(s.getHeightCm()).weightKg(s.getWeightKg()).groupName(s.getGroupName())
                .experimentId(s.getExperimentId()).remarks(s.getRemarks()).createdAt(s.getCreatedAt()).build();
    }

    private SubjectEntity require(Long id) {
        SubjectEntity s = subjectRepository.getById(id);
        if (s == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "subject " + id + " not found");
        }
        return s;
    }

    public SubjectVO create(SubjectRequest req) {
        CurrentUser u = guard.requirePrivileged();
        guard.checkOwnExperiment(u, req.getExperimentId());
        if (req.getSubjectCode() == null || req.getSubjectCode().isBlank()) {
            throw new BizException(ErrorCode.INVALID_PARAM, "subjectCode is required");
        }
        if (subjectRepository.lambdaQuery().eq(SubjectEntity::getSubjectCode, req.getSubjectCode()).count() > 0) {
            throw new BizException(ErrorCode.RESOURCE_CONFLICT, "subjectCode already exists");
        }
        SubjectEntity s = new SubjectEntity();
        apply(s, req);
        s.setSubjectCode(req.getSubjectCode());
        s.setCreatedBy(u.userId());
        subjectRepository.save(s);
        return toVO(s);
    }

    private void apply(SubjectEntity s, SubjectRequest req) {
        if (req.getGender() != null) s.setGender(req.getGender().toUpperCase());
        if (req.getAge() != null) s.setAge(req.getAge());
        if (req.getHeightCm() != null) s.setHeightCm(req.getHeightCm());
        if (req.getWeightKg() != null) s.setWeightKg(req.getWeightKg());
        if (req.getGroupName() != null) s.setGroupName(req.getGroupName());
        if (req.getRemarks() != null) s.setRemarks(req.getRemarks());
        if (req.getExperimentId() != null) s.setExperimentId(req.getExperimentId());
    }

    public PageResult<SubjectVO> list(long page, long pageSize, String groupName, Long experimentId) {
        CurrentUser u = guard.requirePrivileged();
        AccessGuard.ResearchScope sc = u.isAdmin() ? null : guard.scope(u);
        Page<SubjectEntity> p = subjectRepository.lambdaQuery()
                .and(sc != null, w -> {
                    w.eq(SubjectEntity::getCreatedBy, u.userId());
                    if (!sc.experimentIds().isEmpty()) w.or().in(SubjectEntity::getExperimentId, sc.experimentIds());
                })
                .eq(groupName != null && !groupName.isBlank(), SubjectEntity::getGroupName, groupName)
                .eq(experimentId != null, SubjectEntity::getExperimentId, experimentId)
                .orderByAsc(SubjectEntity::getSubjectCode)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, SubjectService::toVO);
    }

    public SubjectVO detail(Long id) {
        guard.requirePrivileged();
        SubjectEntity s = require(id);
        guard.checkSubject(s);
        return toVO(s);
    }

    public SubjectVO update(Long id, SubjectRequest req) {
        CurrentUser u = guard.requirePrivileged();
        SubjectEntity s = require(id);
        guard.checkSubject(s);
        guard.checkOwnExperiment(u, req.getExperimentId());
        if (req.getSubjectCode() != null && !req.getSubjectCode().equals(s.getSubjectCode())) {
            if (subjectRepository.lambdaQuery().eq(SubjectEntity::getSubjectCode, req.getSubjectCode()).count() > 0) {
                throw new BizException(ErrorCode.RESOURCE_CONFLICT, "subjectCode already exists");
            }
            s.setSubjectCode(req.getSubjectCode());
        }
        apply(s, req);
        subjectRepository.updateById(s);
        return toVO(s);
    }

    public void delete(Long id) {
        guard.requirePrivileged();
        guard.checkSubject(require(id));
        subjectRepository.removeById(id);
    }
}
