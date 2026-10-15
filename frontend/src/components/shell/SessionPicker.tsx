'use client'
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { ChevronDown, Radio, RefreshCw } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import type { SessionDetail, SessionStatus } from '@/lib/types'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { dateTime, duration } from '@/lib/format'
import { Spinner, StatusBadge } from '@/components/ui'

/**
 * Generic session list picker. `statusFilter` restricts statuses (e.g. only
 * FINISHED for baseline/replay). Used both in the top bar (global current
 * session) and inside pages.
 */
export function SessionSelect({
  value,
  onChange,
  statusFilter,
  placeholder = '选择 Session',
  className
}: {
  value: string | null
  onChange: (id: string, s?: SessionDetail) => void
  statusFilter?: SessionStatus[]
  placeholder?: string
  className?: string
}) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<SessionDetail[]>([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  const load = async () => {
    setLoading(true)
    setErr(null)
    try {
      const status = statusFilter && statusFilter.length === 1 ? statusFilter[0] : undefined
      const page = await api.sessions.list({ page: 1, pageSize: 30, status, userId: user?.role === 'USER' ? user.userId : undefined })
      let recs = page?.records || []
      if (statusFilter) recs = recs.filter((r) => statusFilter.includes(r.status))
      setItems(recs)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  return (
    <div ref={ref} className={clsx('relative', className)}>
      <button className="btn w-full justify-between gap-3 !rounded-xl" onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center gap-2 truncate">
          <Radio className="h-3.5 w-3.5 text-teal" />
          <span className="num truncate">{value ? `#${value}` : placeholder}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-dim" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[380px] max-w-[90vw] rounded-2xl border border-line bg-panel-2 p-2 shadow-2xl">
          <div className="flex items-center justify-between px-2 py-1 text-xs text-dim">
            <span>最近 Session</span>
            <button className="btn btn-ghost btn-sm" onClick={() => void load()}>
              {loading ? <Spinner className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
            </button>
          </div>
          {err && <div className="px-2 py-2 text-xs text-danger">{err}</div>}
          <div className="max-h-[320px] overflow-y-auto">
            {!loading && !err && items.length === 0 && <div className="px-2 py-6 text-center text-xs text-dim">暂无 Session</div>}
            {items.map((s) => (
              <button
                key={s.sessionId}
                onClick={() => {
                  onChange(s.sessionId, s)
                  setOpen(false)
                }}
                className={clsx(
                  'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-white/5',
                  value === s.sessionId && 'bg-lime/10'
                )}
              >
                <div className="min-w-0">
                  <div className="num truncate text-white">#{s.sessionId}</div>
                  <div className="truncate text-[11px] text-dim">
                    {s.protocol} · {dateTime(s.startTime || s.createdAt)} · {duration(s.durationSeconds)}
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </button>
            ))}
          </div>
          <div className="mt-1 flex gap-2 border-t border-line p-2">
            <input className="input !py-1.5 text-xs" placeholder="输入 sessionId" value={manual} onChange={(e) => setManual(e.target.value.trim())} />
            <button
              className="btn btn-sm"
              disabled={!manual}
              onClick={() => {
                onChange(manual)
                setOpen(false)
              }}
            >
              使用
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function SessionPicker() {
  const { sessionId, setSessionId, session } = useCurrentSession()
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-[11px] uppercase tracking-[0.16em] text-dim xl:inline">当前 Session</span>
      <SessionSelect value={sessionId} onChange={(id) => setSessionId(id)} placeholder="未选择" className="w-[200px]" />
      {session && <StatusBadge status={session.status} />}
    </div>
  )
}
