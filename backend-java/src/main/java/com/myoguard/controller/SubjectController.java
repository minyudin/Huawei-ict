package com.myoguard.controller;

import com.myoguard.application.SubjectService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.SubjectRequest;
import com.myoguard.vo.SubjectVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Research subjects (section 6). */
@RestController
@RequestMapping("/api/v1/subjects")
@RequiredArgsConstructor
public class SubjectController {
    private final SubjectService subjectService;

    @PostMapping
    public ApiResponse<SubjectVO> create(@Valid @RequestBody SubjectRequest req) {
        return ApiResponse.ok(subjectService.create(req));
    }

    @GetMapping
    public ApiResponse<PageResult<SubjectVO>> list(@RequestParam(defaultValue = "1") long page,
                                                   @RequestParam(defaultValue = "20") long pageSize,
                                                   @RequestParam(required = false) String groupName,
                                                   @RequestParam(required = false) Long experimentId) {
        return ApiResponse.ok(subjectService.list(page, pageSize, groupName, experimentId));
    }

    @GetMapping("/{subjectId}")
    public ApiResponse<SubjectVO> detail(@PathVariable Long subjectId) {
        return ApiResponse.ok(subjectService.detail(subjectId));
    }

    @PutMapping("/{subjectId}")
    public ApiResponse<SubjectVO> update(@PathVariable Long subjectId, @Valid @RequestBody SubjectRequest req) {
        return ApiResponse.ok(subjectService.update(subjectId, req));
    }

    @DeleteMapping("/{subjectId}")
    public ApiResponse<Void> delete(@PathVariable Long subjectId) {
        subjectService.delete(subjectId);
        return ApiResponse.ok();
    }
}
