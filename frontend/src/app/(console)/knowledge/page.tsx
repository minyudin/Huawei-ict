'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, Bot, FileText, MessageSquarePlus, Plus, Quote, Send, Trash2, User } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Spinner } from '@/components/ui'
import { C } from '@/components/charts/theme'
import { DISCLAIMER, dateTime } from '@/lib/format'
import type { Conversation, KnowledgeDocument, KnowledgeSource } from '@/lib/types'

interface Msg {
  role: 'user' | 'assistant'
  content: string
  sources?: KnowledgeSource[]
  disclaimer?: string
  generatedBy?: string
  error?: boolean
}

const SUGGESTED = ['什么是 RMS？', 'MDF 为什么会随着疲劳下降？', 'Multi-Peak Ratio 是什么意思？', '这篇 InfoMat 论文发现了什么？', 'Signal Quality 低应该怎么处理？']

export default function KnowledgePage() {
  const { hasRole } = useAuth()
  const { sessionId } = useCurrentSession()
  const { success, error: toastErr } = useToast()
  const convs = useApi(() => api.knowledge.conversations(), [])
  const docs = useApi(() => (hasRole('RESEARCHER', 'ADMIN') ? api.knowledge.documents() : null), [hasRole])
  const [conversationId, setCid] = useState<string | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [withCtx, setWithCtx] = useState(false)
  const [sending, setSending] = useState(false)
  const [loadingConv, setLoadingConv] = useState(false)
  const [activeSources, setActiveSources] = useState<KnowledgeSource[]>([])
  const [docOpen, setDocOpen] = useState(false)
  const [doc, setDoc] = useState({ title: '', content: '' })
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending])

  const ask = async (q: string) => {
    const question = q.trim()
    if (!question || sending) return
    setInput('')
    setMessages((m) => [...m, { role: 'user', content: question }])
    setSending(true)
    try {
      const r = await api.knowledge.chat({ conversationId, question, sessionId: sessionId || null, includeSessionContext: withCtx && !!sessionId })
      setCid(r.conversationId)
      setMessages((m) => [...m, { role: 'assistant', content: r.answer, sources: r.sources, disclaimer: r.disclaimer, generatedBy: r.generatedBy }])
      setActiveSources(r.sources || [])
      if (!conversationId) void convs.reload()
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: errMsg(e), error: true }])
    } finally {
      setSending(false)
    }
  }

  const openConv = async (id: string) => {
    setLoadingConv(true)
    setCid(id)
    try {
      const c = await api.knowledge.conversation(id)
      const ms = (c.messages || []).map((x) => ({ role: x.role, content: x.content, sources: x.sources }))
      setMessages(ms)
      const lastA = [...ms].reverse().find((x) => x.role === 'assistant')
      setActiveSources(lastA?.sources || [])
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setLoadingConv(false)
    }
  }

  const list = asList<Conversation>(convs.data)
  const docList = asList<KnowledgeDocument>(docs.data)

  return (
    <div>
      <PageHeader
        code="11 · KNOWLEDGE ASSISTANT"
        title="肌电知识助手"
        subtitle="RAG：论文 / 补充材料 / 项目文档检索 + 华为云大模型解释。仅用于科普、指标解释与健康管理建议，不替代 CNN 检测，也不输出诊断结论。"
      />
      <div className="grid gap-5 xl:grid-cols-[260px_1fr_320px]">
        {/* conversations */}
        <Card
          title="对话历史"
          icon={<MessageSquarePlus className="h-4 w-4" />}
          bodyClass="!p-2"
          actions={
            <button className="btn btn-ghost btn-sm" onClick={() => { setCid(null); setMessages([]); setActiveSources([]) }}>
              <Plus className="h-3 w-3" />新对话
            </button>
          }
        >
          {convs.error && <ErrorBox error={convs.error} compact onRetry={convs.reload} />}
          {convs.loading && !convs.data && <Loading />}
          {convs.data && list.length === 0 && <div className="px-3 py-6 text-center text-xs text-dim">暂无对话</div>}
          <div className="max-h-[560px] space-y-1 overflow-y-auto">
            {list.map((c) => (
              <div
                key={c.conversationId}
                className={`group flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${conversationId === c.conversationId ? 'bg-lime/10 text-white' : 'text-soft hover:bg-white/5'}`}
                onClick={() => void openConv(c.conversationId)}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate">{c.title || `对话 #${c.conversationId}`}</div>
                  <div className="num text-[10px] text-dim">{dateTime(c.updatedAt || c.createdAt)}</div>
                </div>
                <button
                  className="opacity-0 transition group-hover:opacity-100"
                  title="删除"
                  onClick={async (e) => {
                    e.stopPropagation()
                    try {
                      await api.knowledge.deleteConversation(c.conversationId)
                      if (conversationId === c.conversationId) {
                        setCid(null)
                        setMessages([])
                      }
                      void convs.reload()
                    } catch (err) {
                      toastErr(errMsg(err))
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-dim hover:text-danger" />
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* chat */}
        <section className="card flex min-h-[620px] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5" style={{ maxHeight: 560 }}>
            {loadingConv && <Loading />}
            {!loadingConv && messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-5 py-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal to-lime">
                  <Bot className="h-7 w-7 text-ink" />
                </div>
                <div>
                  <div className="text-lg text-white">你好，我是 MyoGuard 肌电知识助手</div>
                  <div className="mt-1 text-sm text-dim">可以问我关于 sEMG 指标、论文发现、设备佩戴与信号质量的问题</div>
                </div>
                <div className="flex max-w-xl flex-wrap justify-center gap-2">
                  {SUGGESTED.map((q) => (
                    <button key={q} className="chip hover:border-lime/50 hover:text-lime" onClick={() => void ask(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <AnimatePresence initial={false}>
              {messages.map((m, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${m.role === 'user' ? 'bg-panel-3' : 'bg-gradient-to-br from-teal to-lime'}`}>
                    {m.role === 'user' ? <User className="h-4 w-4 text-soft" /> : <Bot className="h-4 w-4 text-ink" />}
                  </div>
                  <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-7 ${m.role === 'user' ? 'bg-lime/[0.12] text-white' : m.error ? 'border border-danger/30 bg-danger/10 text-[#ffb3bb]' : 'border border-line bg-panel-2 text-[#e6eef0]'}`}>
                    <div className="whitespace-pre-wrap">{m.content}</div>
                    {m.role === 'assistant' && !m.error && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[11px] text-dim">
                        {m.sources && m.sources.length > 0 && (
                          <button className="flex items-center gap-1 hover:text-lime" onClick={() => setActiveSources(m.sources || [])}>
                            <Quote className="h-3 w-3" /> {m.sources.length} 条引用
                          </button>
                        )}
                        {m.generatedBy && <Badge color={C.teal}>{m.generatedBy}</Badge>}
                        <span>{m.disclaimer || DISCLAIMER}</span>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {sending && (
              <div className="flex items-center gap-2 text-sm text-dim">
                <Spinner /> 正在检索知识库并生成回答…
              </div>
            )}
            <div ref={endRef} />
          </div>
          <form
            className="border-t border-line p-4"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(input)
            }}
          >
            {messages.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {SUGGESTED.map((q) => (
                  <button type="button" key={q} className="chip !text-[11px]" onClick={() => void ask(q)} disabled={sending}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea
                className="input min-h-[46px] flex-1 resize-none"
                rows={1}
                placeholder="输入问题，Enter 发送，Shift+Enter 换行"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void ask(input)
                  }
                }}
              />
              <button className="btn btn-primary !h-[46px]" disabled={sending || !input.trim()}>
                <Send className="h-4 w-4" />
              </button>
            </div>
            <label className={`mt-2 flex items-center gap-2 text-xs ${sessionId ? 'text-soft' : 'text-dim'}`}>
              <input type="checkbox" className="accent-[#a6db50]" disabled={!sessionId} checked={withCtx && !!sessionId} onChange={(e) => setWithCtx(e.target.checked)} />
              结合当前 Session 数据回答 {sessionId ? <span className="num text-dim">（#{sessionId}）</span> : '（未选择 Session）'}
            </label>
          </form>
        </section>

        {/* sources + documents */}
        <div className="space-y-5">
          <Card title="引用来源 Sources" icon={<Quote className="h-4 w-4" />} bodyClass="!p-3">
            {activeSources.length === 0 && <div className="px-2 py-6 text-center text-xs text-dim">回答的检索片段会显示在这里</div>}
            <div className="max-h-[380px] space-y-2 overflow-y-auto">
              {activeSources.map((s, i) => (
                <div key={i} className="rounded-xl border border-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium text-white">
                      <span className="num mr-1 text-lime">[{i + 1}]</span>
                      {s.title}
                    </div>
                    {typeof s.score === 'number' && <span className="num text-[10px] text-dim">{s.score.toFixed(2)}</span>}
                  </div>
                  <div className="mt-1.5 line-clamp-6 text-[12px] leading-5 text-dim">{s.chunk}</div>
                </div>
              ))}
            </div>
          </Card>
          {hasRole('RESEARCHER', 'ADMIN') && (
            <Card
              title="知识库文档"
              icon={<BookOpen className="h-4 w-4" />}
              bodyClass="!p-3"
              actions={<button className="btn btn-ghost btn-sm" onClick={() => setDocOpen(true)}><Plus className="h-3 w-3" />添加</button>}
            >
              {docs.error && <ErrorBox error={docs.error} compact onRetry={docs.reload} />}
              {docs.data && docList.length === 0 && <Empty text="暂无文档" className="!py-4" />}
              <div className="max-h-[260px] space-y-1 overflow-y-auto">
                {docList.map((d) => (
                  <div key={d.documentId} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-teal" />
                    <span className="flex-1 truncate text-soft">{d.title}</span>
                    {d.chunkCount !== undefined && <span className="num text-[10px] text-dim">{d.chunkCount} chunks</span>}
                    <button
                      className="opacity-0 group-hover:opacity-100"
                      onClick={async () => {
                        if (!window.confirm(`删除文档「${d.title}」？`)) return
                        try {
                          await api.knowledge.deleteDocument(d.documentId)
                          void docs.reload()
                        } catch (e) {
                          toastErr(errMsg(e))
                        }
                      }}
                    >
                      <Trash2 className="h-3 w-3 text-dim hover:text-danger" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Modal open={docOpen} onClose={() => setDocOpen(false)} title="添加知识库文档" width="max-w-2xl">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api.knowledge.addDocument(doc.title, doc.content)
              success('文档已入库')
              setDocOpen(false)
              setDoc({ title: '', content: '' })
              void docs.reload()
            } catch (err) {
              toastErr(errMsg(err))
            }
          }}
        >
          <Field label="标题"><input className="input" required value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} /></Field>
          <Field label="内容（纯文本或 Markdown）"><textarea className="input min-h-[240px] font-mono text-xs" required value={doc.content} onChange={(e) => setDoc({ ...doc, content: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setDocOpen(false)}>取消</button><button className="btn btn-primary">入库</button></div>
        </form>
      </Modal>
      <Disclaimer className="mt-4" />
    </div>
  )
}
