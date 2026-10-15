package com.myoguard.controller;

import com.myoguard.application.NotificationService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.vo.NotificationVO;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** Inbox of the signed-in user. */
@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {
    private final NotificationService notificationService;

    @GetMapping
    public ApiResponse<PageResult<NotificationVO>> list(@RequestParam(defaultValue = "1") long page,
                                                        @RequestParam(defaultValue = "30") long pageSize,
                                                        @RequestParam(defaultValue = "false") boolean unreadOnly) {
        return ApiResponse.ok(notificationService.list(page, pageSize, unreadOnly));
    }

    @GetMapping("/unread-count")
    public ApiResponse<Map<String, Long>> unreadCount() {
        return ApiResponse.ok(notificationService.unreadCount());
    }

    @PostMapping("/{notificationId}/read")
    public ApiResponse<Map<String, Long>> read(@PathVariable Long notificationId) {
        return ApiResponse.ok(notificationService.markRead(notificationId));
    }

    @PostMapping("/read-all")
    public ApiResponse<Map<String, Long>> readAll() {
        return ApiResponse.ok(notificationService.markRead(null));
    }
}
