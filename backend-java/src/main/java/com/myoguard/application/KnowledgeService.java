package com.myoguard.application;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.type.TypeReference;
import com.myoguard.application.agent.HealthAgentTools;
import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.common.JsonCodec;
import com.myoguard.common.PageResult;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.dto.ChatRequest;
import com.myoguard.dto.DocumentRequest;
import com.myoguard.entity.ConversationEntity;
import com.myoguard.entity.MessageEntity;
import com.myoguard.entity.SessionEntity;
import com.myoguard.integration.knowledge.KnowledgeClient;
import com.myoguard.integration.knowledge.dto.ChatTurn;
import com.myoguard.integration.knowledge.dto.KnowledgeChatRequest;
import com.myoguard.integration.knowledge.dto.KnowledgeChatResponse;
import com.myoguard.integration.knowledge.dto.KnowledgeSource;
import com.myoguard.repository.ConversationRepository;
import com.myoguard.repository.MessageRepository;
import com.myoguard.security.CurrentUser;
import com.myoguard.vo.AnalysisSummaryVO;
import com.myoguard.vo.ChatVO;
import com.myoguard.vo.ConversationVO;
import com.myoguard.vo.MessageVO;
import com.myoguard.vo.RealtimeVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Knowledge assistant (contract section 20). Java owns identity, conversation records, session context
 * and the safety disclaimer; the answer comes from the configured {@link KnowledgeClient}. If the
 * knowledge engine is down, chat fails with 8001 and nothing else is affected.
 */
@Service
@RequiredArgsConstructor
public class KnowledgeService {
    public static final String DISCLAIMER = "用于科普与健康管理辅助，不作为临床诊断依据。";

    private final KnowledgeClient knowledgeClient;
    private final ConversationRepository conversationRepository;
    private final MessageRepository messageRepository;
    private final MonitoringQueryService monitoring;
    private final AccessGuard guard;
    private final MyoGuardProperties props;
    private final JsonCodec json;
    private final HealthAgentTools tools;

    public ChatVO chat(ChatRequest req) {
        CurrentUser u = guard.user();
        ConversationEntity conv = null;
        if (req.getConversationId() != null) {
            conv = requireConversation(req.getConversationId(), u);
        }
        List<ChatTurn> history = new ArrayList<>();
        if (conv != null) {
            List<MessageEntity> last = messageRepository.lambdaQuery().eq(MessageEntity::getConversationId, conv.getId())
                    .orderByDesc(MessageEntity::getCreatedAt).last("LIMIT " + props.getKnowledge().getHistorySize()).list();
            Collections.reverse(last);
            for (MessageEntity m : last) {
                history.add(new ChatTurn(m.getRole(), m.getContent()));
            }
        }
        String context = null;
        Long sessionId = req.getSessionId() != null ? req.getSessionId() : (conv == null ? null : conv.getSessionId());
        boolean withSession = Boolean.TRUE.equals(req.getIncludeSessionContext()) && sessionId != null;
        if (withSession) {
            guard.session(sessionId);
        }
        List<HealthAgentTools.ToolResult> toolResults = List.of();
        if (props.getAgent().isEnabled()) {
            // health agent: pick read-only tools from the question, answer from their results
            toolResults = tools.runAll(tools.plan(req.getQuestion(), withSession ? sessionId : null), u.userId(), withSession ? sessionId : null);
            context = HealthAgentTools.context(toolResults);
        } else if (withSession) {
            context = sessionContext(sessionId);
        }
        KnowledgeChatResponse resp = knowledgeClient.chat(KnowledgeChatRequest.builder().question(req.getQuestion())
                .history(history).context(context).topK(props.getKnowledge().getTopK()).build());

        if (conv == null) {
            conv = new ConversationEntity();
            conv.setUserId(u.userId());
            String q = req.getQuestion().trim();
            conv.setTitle(q.length() > 40 ? q.substring(0, 40) + "…" : q);
            conv.setSessionId(sessionId);
            conv.setDeleted(0);
            conversationRepository.save(conv);
        } else {
            conversationRepository.lambdaUpdate().set(ConversationEntity::getUpdatedAt, java.time.LocalDateTime.now(com.myoguard.config.JacksonConfig.ZONE))
                    .eq(ConversationEntity::getId, conv.getId()).update();
        }
        List<Map<String, Object>> sources = sources(resp.getSources());
        List<Map<String, Object>> toolCalls = new ArrayList<>();
        for (HealthAgentTools.ToolResult r : toolResults) {
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("name", r.name());
            t.put("title", r.title());
            t.put("summary", r.summary());
            toolCalls.add(t);
            // kept with the message, so a reopened conversation still shows which data the answer used
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("type", "tool");
            s.put("documentId", "tool:" + r.name());
            s.put("title", r.title());
            s.put("chunk", r.summary());
            s.put("score", null);
            sources.add(s);
        }
        MessageEntity q = new MessageEntity();
        q.setConversationId(conv.getId());
        q.setRole("user");
        q.setContent(req.getQuestion());
        messageRepository.save(q);
        MessageEntity a = new MessageEntity();
        a.setConversationId(conv.getId());
        a.setRole("assistant");
        a.setContent(resp.getAnswer());
        a.setSourcesJson(json.toJson(sources));
        a.setGeneratedBy(resp.getGeneratedBy());
        messageRepository.save(a);
        return ChatVO.builder().conversationId(conv.getId()).answer(resp.getAnswer()).sources(sources)
                .generatedBy(resp.getGeneratedBy()).disclaimer(DISCLAIMER).toolCalls(toolCalls).build();
    }

    private static List<Map<String, Object>> sources(List<KnowledgeSource> list) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (list == null) return out;
        for (KnowledgeSource s : list) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("documentId", s.getDocumentId());
            m.put("title", s.getTitle());
            m.put("chunk", s.getChunk());
            m.put("score", s.getScore());
            out.add(m);
        }
        return out;
    }

    /** Short Chinese summary of the session for retrieval-augmented answers. */
    private String sessionContext(Long sessionId) {
        StringBuilder sb = new StringBuilder();
        try {
            RealtimeVO rt = monitoring.realtime(sessionId);
            AnalysisSummaryVO sum = monitoring.summary(sessionId);
            sb.append("当前监测 Session 状态 ").append(rt.getStatus());
            if (rt.getElapsedSeconds() != null) sb.append(String.format("，已久坐约 %.0f 分钟", rt.getElapsedSeconds() / 60));
            if (rt.getFatigueProbability() != null) sb.append(String.format("，最新疲劳概率 %.0f%%", rt.getFatigueProbability() * 100));
            if (rt.getRiskScore() != null) sb.append(String.format("，风险评分 %.0f（%s）", rt.getRiskScore(), rt.getRiskLevel()));
            if (rt.getStage() != null) sb.append("，疲劳阶段 ").append(rt.getStage());
            if (rt.getSignalQuality() != null) sb.append(String.format("，信号质量 SQI %.0f", rt.getSignalQuality()));
            if (sum.getAverageMdf() != null) sb.append(String.format("；平均 MDF %.1f Hz", sum.getAverageMdf()));
            if (sum.getAverageMultiPeakRatio() != null) sb.append(String.format("，平均多峰比例 %.1f%%", sum.getAverageMultiPeakRatio() * 100));
            if (sum.getFatigueStartSecond() != null) sb.append(String.format("，约第 %.0f 分钟开始出现疲劳", sum.getFatigueStartSecond() / 60));
            sb.append("。");
        } catch (Exception e) {
            return null;
        }
        return sb.toString();
    }

    private ConversationEntity requireConversation(Long id, CurrentUser u) {
        ConversationEntity c = conversationRepository.getById(id);
        if (c == null) {
            throw new BizException(ErrorCode.RESOURCE_NOT_FOUND, "conversation " + id + " not found");
        }
        if (!u.isAdmin() && !c.getUserId().equals(u.userId())) {
            throw new BizException(ErrorCode.FORBIDDEN, "no access to conversation " + id);
        }
        return c;
    }

    public PageResult<ConversationVO> conversations(long page, long pageSize) {
        CurrentUser u = guard.user();
        Page<ConversationEntity> p = conversationRepository.lambdaQuery().eq(ConversationEntity::getUserId, u.userId())
                .orderByDesc(ConversationEntity::getUpdatedAt)
                .page(new Page<>(Math.max(1, page), Math.min(200, Math.max(1, pageSize))));
        return PageResult.of(p, c -> ConversationVO.builder().conversationId(c.getId()).title(c.getTitle()).sessionId(c.getSessionId())
                .createdAt(c.getCreatedAt()).updatedAt(c.getUpdatedAt())
                .messageCount(messageRepository.lambdaQuery().eq(MessageEntity::getConversationId, c.getId()).count().intValue()).build());
    }

    public ConversationVO conversation(Long id) {
        ConversationEntity c = requireConversation(id, guard.user());
        List<MessageVO> msgs = messageRepository.lambdaQuery().eq(MessageEntity::getConversationId, id)
                .orderByAsc(MessageEntity::getCreatedAt).orderByAsc(MessageEntity::getId).list().stream()
                .map(m -> MessageVO.builder().messageId(m.getId()).role(m.getRole()).content(m.getContent())
                        .sources(json.fromJson(m.getSourcesJson(), new TypeReference<List<Map<String, Object>>>() {
                        })).generatedBy(m.getGeneratedBy()).createdAt(m.getCreatedAt()).build()).toList();
        return ConversationVO.builder().conversationId(c.getId()).title(c.getTitle()).sessionId(c.getSessionId())
                .createdAt(c.getCreatedAt()).updatedAt(c.getUpdatedAt()).messageCount(msgs.size()).messages(msgs).build();
    }

    public void deleteConversation(Long id) {
        requireConversation(id, guard.user());
        conversationRepository.removeById(id);
    }

    public List<Map<String, Object>> documents() {
        guard.user();
        return knowledgeClient.listDocuments();
    }

    public Map<String, Object> createDocument(DocumentRequest req) {
        guard.requirePrivileged();
        return knowledgeClient.createDocument(req.getTitle(), req.getContent());
    }

    public void deleteDocument(String documentId) {
        guard.requirePrivileged();
        knowledgeClient.deleteDocument(documentId);
    }

    public boolean isUp() {
        return knowledgeClient.isUp();
    }

    public String provider() {
        return knowledgeClient.provider();
    }
}
