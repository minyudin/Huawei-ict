'use client'
// =============================================================================
// 助手 · 全部对话 (/knowledge) — the full-page assistant: conversation history on the left, the thread with
// its cited sources inline, and (researcher / admin) the knowledge-base documents below. Answers are plain
// text, user messages a light bubble — same as the right column.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { ArrowUp, Trash2 } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { DISCLAIMER, dateTime } from '@/lib/format'
import type { Conversation, KnowledgeDocument, KnowledgeSource } from '@/lib/types'
import { confirmDialog, Button, EmptyState, ErrorState, Field, INPUT_CLS, LoadingState, PageHeading, Section, Spinner } from '@/components/workspace/ui'
import { shortId } from '@/components/workspace/context'
import Typewriter from '@/components/workspace/Typewriter'

interface Msg {
  role: 'user' | 'assistant'
  content: string
  sources?: KnowledgeSource[]
  generatedBy?: string
  animate?: boolean
}

const SUGGESTED = ['什么是 RMS？', 'MDF 为什么会随着疲劳下降？', '多峰弱肌电是什么意思？', '这篇 InfoMat 论文发现了什么？', '信号质量低应该怎么处理？']

const isTool = (s: KnowledgeSource) => s.type === 'tool' || !!s.documentId?.startsWith('tool:')

function Sources({ items }: { items: KnowledgeSource[] }) {
  const [open, setOpen] = useState(false)
  const tools = items.filter(isTool)
  const docs = items.length - tools.length
  // the health agent's data first, then knowledge-base chunks
  const ordered = [...tools, ...items.filter((s) => !isTool(s))]
  const label = [tools.length ? `依据 ${tools.length} 项数据` : null, docs ? `参考 ${docs} 条资料` : null].filter(Boolean).join(' · ')
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-[12px] text-ink-3 transition-colors hover:text-ink">
        {label} {open ? '↑' : '↓'}
      </button>
      {open && (
        <ol className="mt-2 divide-y divide-rule">
          {ordered.map((s, i) => (
            <li key={i} className="py-3">
              <p className="flex items-baseline justify-between gap-4 text-[13px] text-ink">
                <span>
                  <span className="mr-1.5 tabular-nums text-ink-3">[{i + 1}]</span>
                  {isTool(s) && <span className="mr-1.5 text-teal">数据</span>}
                  {s.title}
                </span>
                {typeof s.score === 'number' && <span className="text-[11px] tabular-nums text-ink-3">{s.score.toFixed(2)}</span>}
              </p>
              <p className="mt-1 line-clamp-4 text-[12px] leading-relaxed text-ink-3">{s.chunk}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Documents() {
  const docs = useApi(() => api.knowledge.documents(), [])
  const list = asList<KnowledgeDocument>(docs.data)
  const [open, setOpen] = useState(false)
  const [doc, setDoc] = useState({ title: '', content: '' })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  const submit = async () => {
    setBusy(true)
    setNote(null)
    try {
      await api.knowledge.addDocument(doc.title, doc.content)
      setDoc({ title: '', content: '' })
      setOpen(false)
      setNote({ ok: true, text: '文档已入库。' })
      void docs.reload()
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }
  const remove = async (d: KnowledgeDocument) => {
    if (!(await confirmDialog({ title: `删除文档「${d.title}」？`, body: '删除后助手不再引用这份文档。', confirmText: '删除', danger: true }))) return
    setNote(null)
    try {
      await api.knowledge.deleteDocument(d.documentId)
      void docs.reload()
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
    }
  }

  return (
    <Section
      title="知识库文档"
      meta={docs.data ? `${list.length} 篇` : undefined}
      actions={
        !open && (
          <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
            添加文档
          </Button>
        )
      }
    >
      {open && (
        <form
          className="mb-6 space-y-4 border-y border-rule py-6"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Field label="标题">
            <input className={INPUT_CLS} required value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} />
          </Field>
          <Field label="内容（纯文本或 Markdown）">
            <textarea
              className={clsx(INPUT_CLS, 'h-auto min-h-[200px] py-2 font-mono text-[12px] leading-relaxed')}
              required
              value={doc.content}
              onChange={(e) => setDoc({ ...doc, content: e.target.value })}
            />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy}>
              {busy && <Spinner className="h-3.5 w-3.5" />}入库
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              取消
            </Button>
          </div>
        </form>
      )}
      {note && <p className={clsx('mb-4 text-[13px]', note.ok ? 'text-ink-3' : 'text-err')}>{note.text}</p>}
      {docs.error && !docs.data && <ErrorState message={docs.error.message} onRetry={docs.reload} />}
      {docs.loading && !docs.data && <LoadingState />}
      {docs.data && list.length === 0 && <EmptyState art="data" title="还没有文档" hint="用上方表单上传说明文档或论文摘要，助手回答时会引用它们。" />}
      {list.length > 0 && (
        <ul className="divide-y divide-rule">
          {list.map((d) => (
            <li key={d.documentId} className="group flex items-center gap-4 px-3 py-3 text-[14px] transition-colors hover:bg-g-100">
              <span className="min-w-0 flex-1 truncate text-ink-2">{d.title}</span>
              {d.chunkCount !== undefined && <span className="text-[12px] tabular-nums text-ink-3">{d.chunkCount} 段</span>}
              <button
                type="button"
                onClick={() => void remove(d)}
                aria-label={`删除 ${d.title}`}
                className="text-ink-3 opacity-100 transition-all hover:text-err md:opacity-0 md:group-hover:opacity-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

export default function KnowledgePage() {
  const { hasRole } = useAuth()
  const { sessionId } = useCurrentSession()
  const convs = useApi(() => api.knowledge.conversations(), [])
  const list = asList<Conversation>(convs.data)
  const [cid, setCid] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [q, setQ] = useState('')
  const [withCtx, setWithCtx] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loadingConv, setLoadingConv] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (msgs.length) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [msgs, busy])

  const ask = async (text: string) => {
    const question = text.trim()
    if (!question || busy) return
    setQ('')
    setErr(null)
    setMsgs((m) => [...m, { role: 'user', content: question }])
    setBusy(true)
    try {
      const r = await api.knowledge.chat({ conversationId: cid, question, sessionId: sessionId || null, includeSessionContext: withCtx && !!sessionId })
      setCid(r.conversationId)
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, sources: r.sources, generatedBy: r.generatedBy, animate: true }])
      if (!cid) void convs.reload()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const openConv = async (id: string) => {
    setLoadingConv(true)
    setErr(null)
    setCid(id)
    try {
      const c = await api.knowledge.conversation(id)
      setMsgs((c.messages || []).map((x) => ({ role: x.role, content: x.content, sources: x.sources, generatedBy: x.generatedBy })))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setLoadingConv(false)
    }
  }

  const reset = () => {
    setCid(null)
    setMsgs([])
    setErr(null)
  }

  const removeConv = async (id: string) => {
    if (!(await confirmDialog({ title: '删除这段对话？', body: '删除后无法恢复。', confirmText: '删除', danger: true }))) return
    try {
      await api.knowledge.deleteConversation(id)
      if (cid === id) reset()
      void convs.reload()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <div className="space-y-14">
      <PageHeading
        title="助手"
        subtitle="检索论文、补充材料与项目文档后作答，用于指标解释、科普和健康管理建议，不替代模型检测，也不给出诊断结论。"
        actions={
          <Button variant="secondary" onClick={reset}>
            新对话
          </Button>
        }
      />

      <div className="grid gap-10 md:grid-cols-[200px_1fr]">
        <nav aria-label="对话历史">
          <p className="mb-3 text-[12px] text-ink-3">对话历史</p>
          {convs.error && !convs.data && <ErrorState message={convs.error.message} onRetry={convs.reload} />}
          {convs.loading && !convs.data && <Spinner className="h-3.5 w-3.5 text-ink-3" />}
          {convs.data && list.length === 0 && <p className="text-[13px] text-ink-3">暂无对话</p>}
          <ul className="space-y-0.5">
            {list.map((c) => (
              <li key={c.conversationId} className="group relative">
                <button
                  type="button"
                  onClick={() => void openConv(c.conversationId)}
                  className={clsx(
                    'block w-full rounded-lg py-2 pl-2.5 pr-7 text-left transition-colors',
                    cid === c.conversationId ? 'bg-g-150' : 'hover:bg-g-100'
                  )}
                >
                  <span className={clsx('block truncate text-[13px]', cid === c.conversationId ? 'text-ink' : 'text-ink-2')}>
                    {c.title || `对话 ${shortId(c.conversationId)}`}
                  </span>
                  <span className="block text-[11px] tabular-nums text-ink-3">{dateTime(c.updatedAt || c.createdAt)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void removeConv(c.conversationId)}
                  aria-label="删除对话"
                  className="absolute right-1.5 top-2.5 text-ink-3 opacity-100 transition-all hover:text-err md:opacity-0 md:group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          {loadingConv && <LoadingState />}
          {!loadingConv && msgs.length === 0 && (
            <div>
              <p className="text-[19px] font-medium text-ink">有什么想了解的？</p>
              <p className="mt-1.5 text-[13px] text-ink-3">关于 sEMG 指标、论文发现、贴片佩戴和信号质量，都可以问。</p>
              <div className="mt-6 divide-y divide-rule">
                {SUGGESTED.map((x) => (
                  <button
                    key={x}
                    type="button"
                    onClick={() => void ask(x)}
                    className="group flex w-full items-center justify-between px-1 py-3 text-left text-[14px] text-ink-2 transition-colors hover:text-ink"
                  >
                    {x}
                    <span className="text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-teal">→</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!loadingConv && msgs.length > 0 && (
            <div className="space-y-6">
              {msgs.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl bg-g-150 px-4 py-2.5 text-[14px] leading-relaxed text-ink">{m.content}</p>
                  </div>
                ) : (
                  <div key={i}>
                    <Typewriter
                      text={m.content}
                      animate={m.animate}
                      onTick={() => endRef.current?.scrollIntoView({ block: 'nearest' })}
                      className="whitespace-pre-wrap text-[14px] leading-[1.8] text-ink-2"
                      after={m.sources && m.sources.length > 0 && <Sources items={m.sources} />}
                    />
                  </div>
                )
              )}
              {busy && (
                <p className="flex items-center gap-2 text-[13px] text-ink-3">
                  <Spinner className="h-3 w-3 text-teal" /> 正在检索知识库并生成回答…
                </p>
              )}
              <div ref={endRef} />
            </div>
          )}
          {err && <p className="mt-4 text-[13px] text-err">{err}</p>}

          <form
            className="mt-8 rounded-2xl border border-rule bg-white px-3 pb-2 pt-2.5 transition-colors focus-within:border-ink/30"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(q)
            }}
          >
            <textarea
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void ask(q)
                }
              }}
              rows={3}
              placeholder="输入问题…"
              className="block max-h-48 min-h-[64px] w-full resize-none bg-transparent px-1 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink-3"
            />
            <div className="mt-1 flex items-center justify-between gap-3">
              <label className={clsx('flex items-center gap-2 px-1 text-[12px]', sessionId ? 'text-ink-3' : 'text-ink-3')}>
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-teal"
                  disabled={!sessionId}
                  checked={withCtx && !!sessionId}
                  onChange={(e) => setWithCtx(e.target.checked)}
                />
                {sessionId ? `结合会话 ${shortId(sessionId)} 的数据回答` : '未选择会话'}
              </label>
              <button
                type="submit"
                disabled={!q.trim() || busy}
                aria-label="发送"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal text-white transition-colors hover:bg-teal-600 disabled:bg-ink/15"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      {hasRole('RESEARCHER', 'ADMIN') && <Documents />}

      <p className="text-[12px] text-ink-3">
        {msgs.some((m) => m.generatedBy === 'HUAWEI_LLM') && '由华为云提供服务 · '}
        {DISCLAIMER}
      </p>
    </div>
  )
}
