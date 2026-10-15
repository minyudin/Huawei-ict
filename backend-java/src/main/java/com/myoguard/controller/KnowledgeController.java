package com.myoguard.controller;

import com.myoguard.application.KnowledgeService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.ChatRequest;
import com.myoguard.dto.DocumentRequest;
import com.myoguard.vo.ChatVO;
import com.myoguard.vo.ConversationVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Knowledge assistant (section 20). */
@RestController
@RequestMapping("/api/v1/knowledge")
@RequiredArgsConstructor
public class KnowledgeController {
    private final KnowledgeService knowledgeService;

    @PostMapping("/chat")
    public ApiResponse<ChatVO> chat(@Valid @RequestBody ChatRequest req) {
        return ApiResponse.ok(knowledgeService.chat(req));
    }

    @GetMapping("/conversations")
    public ApiResponse<PageResult<ConversationVO>> conversations(@RequestParam(defaultValue = "1") long page,
                                                                 @RequestParam(defaultValue = "50") long pageSize) {
        return ApiResponse.ok(knowledgeService.conversations(page, pageSize));
    }

    @GetMapping("/conversations/{conversationId}")
    public ApiResponse<ConversationVO> conversation(@PathVariable Long conversationId) {
        return ApiResponse.ok(knowledgeService.conversation(conversationId));
    }

    @DeleteMapping("/conversations/{conversationId}")
    public ApiResponse<Void> deleteConversation(@PathVariable Long conversationId) {
        knowledgeService.deleteConversation(conversationId);
        return ApiResponse.ok();
    }

    @GetMapping("/documents")
    public ApiResponse<List<Map<String, Object>>> documents() {
        return ApiResponse.ok(knowledgeService.documents());
    }

    @PostMapping("/documents")
    public ApiResponse<Map<String, Object>> createDocument(@Valid @RequestBody DocumentRequest req) {
        return ApiResponse.ok(knowledgeService.createDocument(req));
    }

    @DeleteMapping("/documents/{documentId}")
    public ApiResponse<Void> deleteDocument(@PathVariable String documentId) {
        knowledgeService.deleteDocument(documentId);
        return ApiResponse.ok();
    }
}
