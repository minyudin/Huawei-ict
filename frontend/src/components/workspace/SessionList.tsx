'use client'
// =============================================================================
// Left-rail session list — like the conversation list of a chat client: running sessions pinned on top, the
// rest grouped by day (today / yesterday / date). Each row: protocol, short id, start time, duration, risk.
// =============================================================================
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { api, asList } from '@/lib/api'
import type { SessionDetail } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { duration } from '@/lib/format'
import { riskLevelOf } from './ui'
import { protocolLabel, sessionHref, shortId, timeOf, useWorkspace } from './context'

const RISK_DOT = { LOW: 'bg-[#94D4C6]', MEDIUM: 'bg-teal', HIGH: 'bg-[#B8625C]' } as const

function dayKey(s: SessionDetail) {
  const v = s.startTime || s.createdAt
  const d = v ? new Date(v) : null
  if (!d || Number.isNaN(d.getTime())) return '更早'
  const today = new Date()
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((startOf(today) - startOf(d)) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function Row({ s, active, onPick }: { s: SessionDetail; active: boolean; onPick: () => void }) {
  const running = s.status === 'RUNNING'
  const lv = riskLevelOf(null, s.latestRiskScore)
  return (
    <li>
      <Link
        href={sessionHref(s)}
        onClick={onPick}
        title={`会话 ${s.sessionId}`}
        className={clsx(
          'group relative flex items-start gap-2.5 rounded-md px-3 py-2 transition-colors',
          active ? 'bg-[#ECE9E2]' : 'hover:bg-[#EFECE6]'
        )}
      >
        {active && <span aria-hidden className="absolute inset-y-[11px] left-0 w-[2px] rounded-full bg-teal" />}
        <span
          aria-hidden
          className={clsx(
            'mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full',
            running ? 'animate-pulse-dot bg-teal' : s.status === 'PAUSED' ? 'bg-ink/40' : 'bg-ink/20'
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={clsx('truncate text-[13px]', active ? 'font-medium text-ink' : 'text-ink/75')}>
              {protocolLabel(s.protocol)}
              <span className="ml-1.5 text-[12px] tabular-nums text-ink/40">{shortId(s.sessionId)}</span>
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-ink/40">{timeOf(s.startTime || s.createdAt)}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink/45">
            {running ? <span className="text-teal">监测中</span> : <span className="tabular-nums">{duration(s.durationSeconds)}</span>}
            {typeof s.latestRiskScore === 'number' && lv && (
              <span className="flex items-center gap-1 tabular-nums">
                <span className={clsx('h-1.5 w-1.5 rounded-full', RISK_DOT[lv])} />
                {Math.round(s.latestRiskScore)}
              </span>
            )}
            {s.sourceType === 'SIMULATION' && <span className="text-[11px] text-ink/35">仿真</span>}
          </span>
        </span>
      </Link>
    </li>
  )
}

export default function SessionList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() || ''
  const { user } = useAuth()
  const { setSessionId } = useCurrentSession()
  const { sessionsVersion } = useWorkspace()
  const list = useApi(
    () => api.sessions.list({ page: 1, pageSize: 30, userId: user?.role === 'USER' ? user.userId : undefined }),
    [user?.userId, sessionsVersion],
    { interval: 15000, keepPrevious: true }
  )
  const sessions = asList<SessionDetail>(list.data)
  const running = sessions.filter((s) => s.status === 'RUNNING')
  const rest = sessions.filter((s) => s.status !== 'RUNNING')
  const groups: { key: string; items: SessionDetail[] }[] = []
  for (const s of rest) {
    const k = dayKey(s)
    const g = groups.find((x) => x.key === k)
    if (g) g.items.push(s)
    else groups.push({ key: k, items: [s] })
  }

  const pick = (id: string) => () => {
    setSessionId(id)
    onNavigate?.()
  }
  const isActive = (id: string) => pathname === `/s/${id}` || pathname.startsWith(`/s/${id}/`)

  if (list.loading && !list.data) return <p className="px-3 py-2 text-[12px] text-ink/40">加载会话…</p>
  if (!sessions.length)
    return <p className="px-3 py-2 text-[12px] leading-relaxed text-ink/45">还没有会话。点击上方「开始监测」创建第一次监测。</p>

  return (
    <div className="space-y-3">
      {running.length > 0 && (
        <div>
          <p className="px-3 pb-1 text-[11px] text-ink/40">进行中</p>
          <ul className="space-y-0.5">
            {running.map((s) => (
              <Row key={s.sessionId} s={s} active={isActive(s.sessionId)} onPick={pick(s.sessionId)} />
            ))}
          </ul>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.key}>
          <p className="px-3 pb-1 text-[11px] text-ink/40">{g.key}</p>
          <ul className="space-y-0.5">
            {g.items.map((s) => (
              <Row key={s.sessionId} s={s} active={isActive(s.sessionId)} onPick={pick(s.sessionId)} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
