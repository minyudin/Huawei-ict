package com.myoguard.controller;

import com.myoguard.application.AuditService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.vo.AuditLogVO;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Audit trail (ADMIN). */
@RestController
@RequestMapping("/api/v1/audit-logs")
@RequiredArgsConstructor
public class AuditController {
    private final AuditService auditService;

    @GetMapping
    public ApiResponse<PageResult<AuditLogVO>> list(@RequestParam(defaultValue = "1") long page,
                                                    @RequestParam(defaultValue = "30") long pageSize) {
        return ApiResponse.ok(auditService.list(page, pageSize));
    }
}
