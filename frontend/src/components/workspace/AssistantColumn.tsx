'use client'
// =============================================================================
// Right column — the AI assistant, a drawer (docked beside the content from 1280px). Lives in the shell, so the conversation survives page changes.
// On a session page (/s/[id]) every question carries that session as context; elsewhere it is a general
// knowledge question. Assistant answers are plain text (no bubbles), user messages a light bubble.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { ArrowUp, PanelRightClose, SquarePen } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { Spinner } from './ui'
import { shortId } from './context'
import Typewriter from './Typewriter'

interface Msg {
  role: 'user' | 'assistant'
  text: string
  sources?: number
  /** titles of the health-agent tools the answer is based on */
  tools?: string[]
  animate?: boolean
}

const SESSION_QUICK = ['这次会话的风险为什么升高？', '我现在应该做什么？', '左右两侧有差异吗？']
const GENERAL_QUICK = ['为什么今天风险比昨天高？', '我这周的状态怎么样？', '给我一个今天的活动计划']

export default function AssistantColumn({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname() || ''
  const m = pathname.match(/^\/s\/([^/]+)/)
  const sessionId = m ? decodeURIComponent(m[1]) : null

  const [msgs, setMsgs] = useState<Msg[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const conv = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, busy])

  const ask = async (question: string) => {
    const text = question.trim()
    if (!text || busy) return
    setQ('')
    setErr(null)
    setMsgs((x) => [...x, { role: 'user', text }])
    setBusy(true)
    try {
      const r = await api.knowledge.chat({ conversationId: conv.current, question: text, sessionId, includeSessionContext: !!sessionId })
      conv.current = r.conversationId
      const tools = (r.toolCalls ?? []).map((t) => t.title)
      const docs = (r.sources ?? []).filter((s) => s.type !== 'tool' && !s.documentId?.startsWith('tool:')).length
      setMsgs((x) => [...x, { role: 'assistant', text: r.answer, sources: docs, tools, animate: true }])
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    conv.current = null
    setMsgs([])
    setErr(null)
  }

  return (
    <aside
      aria-hidden={!open}
      className={clsx(
        'fixed inset-y-0 right-0 z-50 flex w-[380px] max-w-[92vw] flex-col bg-g-100 transition-transform duration-300 ease-out print:hidden',
        'xl:z-20',
        open ? 'translate-x-0 shadow-[0_0_40px_rgba(20,20,20,0.10)] xl:shadow-none' : 'translate-x-full'
      )}
    >
      {/* header */}
      <div className="flex h-14 shrink-0 items-center gap-3 px-6">
        <span className="text-[15px] font-medium text-ink">助手</span>
        {sessionId && <span className="truncate text-[12px] text-ink-3">关联 会话 {shortId(sessionId)}</span>}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={reset} title="新对话" aria-label="新对话" className="flex h-8 w-8 items-center justify-center text-ink-3 transition-colors hover:text-ink">
            <SquarePen className="h-4 w-4" />
          </button>
          <Link href="/knowledge" className="px-2 text-[12px] text-ink-3 transition-colors hover:text-ink">
            全部对话
          </Link>
          <button type="button" onClick={onClose} title="收起助手" aria-label="收起助手" className="flex h-8 w-8 items-center justify-center text-ink-3 transition-colors hover:text-ink">
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* thread */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
        {msgs.length === 0 ? (
          <div className="pt-10">
            <p className="text-[19px] font-medium text-ink">有什么想了解的？</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">
              {sessionId ? '提问会自动附带这次会话的监测数据。' : '关于久坐、腰部肌肉疲劳和 MyoGuard 的使用，都可以问。'}
            </p>
            <div className="mt-6 space-y-1">
              {(sessionId ? SESSION_QUICK : GENERAL_QUICK).map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => void ask(x)}
                  className="group flex w-full items-center justify-between py-2 text-left text-[14px] text-ink-2 transition-colors hover:text-ink"
                >
                  {x}
                  <span className="text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-teal">→</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5 pt-2">
            {msgs.map((msg, i) =>
              msg.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-g-150 px-3.5 py-2 text-[14px] leading-relaxed text-ink">{msg.text}</p>
                </div>
              ) : (
                <div key={i}>
                  <Typewriter
                    text={msg.text}
                    animate={msg.animate}
                    onTick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight })}
                    className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2"
                    after={
                      (!!msg.sources || !!msg.tools?.length) && (
                        <p className="mt-1.5 text-[12px] text-ink-3">
                          {[msg.tools?.length ? `依据：${msg.tools.join('、')}` : null, msg.sources ? `参考 ${msg.sources} 条资料` : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )
                    }
                  />
                </div>
              )
            )}
            {busy && (
              <p className="flex items-center gap-2 text-[13px] text-ink-3">
                <Spinner className="h-3 w-3 text-teal" /> 正在思考…
              </p>
            )}
            {err && <p className="text-[13px] text-err">{err}</p>}
          </div>
        )}
      </div>

      {/* composer */}
      <div className="shrink-0 px-5 pb-5">
        <form
          className="rounded-2xl border border-rule bg-white px-3 pb-2 pt-2.5 transition-colors focus-within:border-ink/30"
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
            rows={2}
            placeholder={sessionId ? '问问这次会话…' : '输入问题…'}
            className="block max-h-36 min-h-[44px] w-full resize-none bg-transparent px-1 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink-3"
          />
          <div className="mt-1 flex items-center justify-end">
            <button
              type="submit"
              disabled={!q.trim() || busy}
              aria-label="发送"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-teal text-white transition-colors hover:bg-teal-600 disabled:bg-ink/15"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </aside>
  )
}
