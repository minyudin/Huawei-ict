'use client'
// =============================================================================
// Left-rail session list — like the conversation list of a chat client: running sessions pinned on top, the
// marked (标记) sessions next, the rest grouped by day (today / yesterday / date). Archived sessions are hidden
// here and listed under 会话记录 → 已归档. Each row: protocol, short id, start time, duration, risk, and a
// hover "…" menu to rename / mark / archive.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { Archive, Flag, MoreHorizontal, Pencil, Search, SlidersHorizontal, X } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import type { Device, SessionDetail } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { duration } from '@/lib/format'
import { riskLevelOf } from './ui'
import { sessionHref, sessionName, shortId, timeOf, useWorkspace } from './context'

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

type Flags = { title?: string; pinned?: boolean; archived?: boolean }

/** Inline name editor: Enter / blur saves, Esc cancels, an empty value resets to the default name. */
export function RenameInput({
  s,
  onDone,
  className
}: {
  s: SessionDetail
  onDone: (title: string | null) => void
  className?: string
}) {
  const [v, setV] = useState(s.title ?? '')
  const done = useRef(false)
  const finish = (title: string | null) => {
    if (done.current) return
    done.current = true
    onDone(title)
  }
  const save = () => finish(v.trim() === (s.title ?? '') ? null : v.trim())
  return (
    <input
      autoFocus
      value={v}
      maxLength={64}
      placeholder={sessionName({ protocol: s.protocol })}
      aria-label="会话名称"
      onChange={(e) => setV(e.target.value)}
      onFocus={(e) => e.target.select()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save()
        if (e.key === 'Escape') finish(null)
      }}
      onBlur={save}
      className={clsx(
        'w-full rounded-md border border-teal/60 bg-white px-2 py-1 text-[13px] text-ink outline-none ring-2 ring-teal/15',
        className
      )}
    />
  )
}

function RowMenu({
  s,
  onAction,
  onRename
}: {
  s: SessionDetail
  onAction: (s: SessionDetail, body: Flags) => void
  onRename: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const live = s.status === 'RUNNING' || s.status === 'PAUSED'

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const item = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-ink/75 transition-colors hover:bg-[#F5F3EE] disabled:text-ink/25 disabled:hover:bg-transparent'
  return (
    <div ref={ref} className="absolute right-1.5 top-1.5">
      <button
        type="button"
        aria-label="更多操作"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          'flex h-6 w-6 items-center justify-center rounded-md text-ink/45 transition hover:bg-[#E4E0D6] hover:text-ink',
          open ? 'bg-[#E4E0D6] opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        )}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-7 z-30 w-32 overflow-hidden rounded-lg border border-rule bg-white py-1 shadow-[0_4px_16px_rgba(20,20,20,0.06)]">
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false)
              onRename()
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            重命名
          </button>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false)
              onAction(s, { pinned: !s.pinned })
            }}
          >
            <Flag className="h-3.5 w-3.5" />
            {s.pinned ? '取消标记' : '标记'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={live}
            title={live ? '结束会话后才能归档' : undefined}
            className={item}
            onClick={() => {
              setOpen(false)
              onAction(s, { archived: true })
            }}
          >
            <Archive className="h-3.5 w-3.5" />
            归档
          </button>
        </div>
      )}
    </div>
  )
}

type Live = { text: string; tone: 'live' | 'warn' | 'muted' } | null

/** what a session is doing right now, for the second line of a row */
function liveState(s: SessionDetail, deviceOnline: (id?: string | number) => boolean | undefined): Live {
  if (s.status === 'RUNNING') {
    if (s.sourceType === 'DEVICE' && deviceOnline(s.deviceId) === false) return { text: '设备离线', tone: 'warn' }
    if (s.sourceType === 'FILE_IMPORT') return { text: '分析中', tone: 'live' }
    return { text: '监测中', tone: 'live' }
  }
  if (s.status === 'PAUSED') return { text: '已暂停', tone: 'muted' }
  if (s.status === 'CREATED') return { text: '待开始', tone: 'muted' }
  if (s.status === 'ERROR') return { text: '异常', tone: 'warn' }
  return null
}

const LIVE_TEXT = { live: 'text-teal', warn: 'text-err', muted: 'text-ink/50' } as const

function Row({
  s,
  active,
  onPick,
  onAction,
  live: state
}: {
  s: SessionDetail
  active: boolean
  onPick: () => void
  onAction: (s: SessionDetail, body: Flags) => void
  live: Live
}) {
  const running = s.status === 'RUNNING'
  const lv = riskLevelOf(null, s.latestRiskScore)
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <li className="px-1.5 py-1">
        <RenameInput
          s={s}
          onDone={(title) => {
            setEditing(false)
            if (title !== null) onAction(s, { title })
          }}
        />
      </li>
    )
  return (
    <li className="group relative">
      <Link
        href={sessionHref(s)}
        onClick={onPick}
        title={`会话 ${s.sessionId}`}
        className={clsx(
          'relative flex items-start gap-2.5 rounded-md px-3 py-2 transition-colors',
          active ? 'bg-[#ECE9E2]' : 'hover:bg-[#EFECE6]'
        )}
      >
        {lv && typeof s.latestRiskScore === 'number' ? (
          <span aria-hidden title={`风险 ${Math.round(s.latestRiskScore)}`} className={clsx('absolute inset-y-[9px] left-0 w-[2px] rounded-full', RISK_DOT[lv])} />
        ) : (
          active && <span aria-hidden className="absolute inset-y-[11px] left-0 w-[2px] rounded-full bg-teal" />
        )}
        <span
          aria-hidden
          className={clsx(
            'mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full',
            state?.tone === 'warn' ? 'bg-err' : running ? 'animate-pulse-dot bg-teal' : s.status === 'PAUSED' ? 'bg-ink/40' : 'bg-ink/20'
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={clsx('flex min-w-0 items-baseline truncate text-[13px]', active ? 'font-medium text-ink' : 'text-ink/75')}>
              {sessionName(s)}
              <span className="ml-1.5 text-[12px] tabular-nums text-ink/40">{shortId(s.sessionId)}</span>
              {s.pinned && <Flag aria-label="已标记" className="ml-1.5 h-3 w-3 shrink-0 self-center fill-teal text-teal" />}
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-ink/40 transition-opacity group-hover:opacity-0">
              {timeOf(s.startTime || s.createdAt)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink/45">
            {state ? <span className={LIVE_TEXT[state.tone]}>{state.text}</span> : <span className="tabular-nums">{duration(s.durationSeconds)}</span>}
            {running && <span className="tabular-nums">{duration(s.durationSeconds)}</span>}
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
      <RowMenu s={s} onAction={onAction} onRename={() => setEditing(true)} />
    </li>
  )
}

export default function SessionList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() || ''
  const { user } = useAuth()
  const { setSessionId } = useCurrentSession()
  const { sessionsVersion, bumpSessions } = useWorkspace()
  const [err, setErr] = useState<string | null>(null)
  const userId = user?.role === 'USER' ? user.userId : undefined
  const [q, setQ] = useState('')
  const [source, setSource] = useState<'' | 'DEVICE' | 'FILE_IMPORT' | 'SIMULATION'>('')
  const [highOnly, setHighOnly] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [fast, setFast] = useState(false)
  const filtering = !!q.trim() || !!source || highOnly
  const list = useApi(
    () => api.sessions.list({ page: 1, pageSize: filtering ? 100 : 30, userId, archived: false }),
    [user?.userId, sessionsVersion, filtering],
    { interval: fast ? 5000 : 15000, keepPrevious: true }
  )
  const marked = useApi(
    () => api.sessions.list({ page: 1, pageSize: 50, userId, pinned: true, archived: false }),
    [user?.userId, sessionsVersion],
    { interval: 15000, keepPrevious: true }
  )
  const all = asList<SessionDetail>(list.data)
  const hasLiveDevice = all.some((s) => s.status === 'RUNNING' && s.sourceType === 'DEVICE')
  const devs = useApi(() => (hasLiveDevice ? api.devices.list({ page: 1, pageSize: 50 }) : null), [hasLiveDevice], { interval: 10000, keepPrevious: true })
  const online = new Map(asList<Device>(devs.data).map((d) => [String(d.deviceId), d.status === 'ONLINE']))
  const deviceOnline = (id?: string | number) => (id == null || !devs.data ? undefined : online.get(String(id)))
  const anyLive = all.some((s) => s.status === 'RUNNING' || s.status === 'PAUSED')
  useEffect(() => setFast(anyLive), [anyLive])
  const term = q.trim().toLowerCase()
  const sessions = all.filter(
    (s) =>
      (!term || sessionName(s).toLowerCase().includes(term) || String(s.sessionId).includes(term.replace(/^#/, ''))) &&
      (!source || s.sourceType === source) &&
      (!highOnly || (s.latestRiskScore ?? 0) >= 70 || s.latestRiskLevel === 'HIGH')
  )
  const pinnedList = filtering ? [] : asList<SessionDetail>(marked.data).filter((s) => s.status !== 'RUNNING')
  const pinnedIds = new Set(pinnedList.map((s) => s.sessionId))
  const running = sessions.filter((s) => s.status === 'RUNNING')
  const rest = sessions.filter((s) => s.status !== 'RUNNING' && !pinnedIds.has(s.sessionId))

  const act = async (s: SessionDetail, body: Flags) => {
    setErr(null)
    try {
      await api.sessions.update(s.sessionId, body)
      bumpSessions()
    } catch (e) {
      setErr(errMsg(e))
    }
  }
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
  if (!all.length && !filtering)
    return <p className="px-3 py-2 text-[12px] leading-relaxed text-ink/45">还没有会话。点击上方「开始监测」创建第一次监测。</p>

  const chip = (on: boolean) =>
    clsx('rounded-full border px-2.5 py-0.5 text-[11px] transition-colors', on ? 'border-teal bg-[#EAF6F3] text-[#2F7F78]' : 'border-[#DEDAD0] text-ink/55 hover:text-ink')
  return (
    <div className="space-y-3">
      <div className="px-1.5">
        <div className="flex items-center gap-1">
          <label className="flex h-8 flex-1 items-center gap-2 rounded-md border border-transparent bg-[#ECE9E2]/70 px-2.5 focus-within:border-teal/50 focus-within:bg-white">
            <Search className="h-3.5 w-3.5 shrink-0 text-ink/35" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQ('')}
              placeholder="搜索会话"
              aria-label="搜索会话"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-ink/35"
            />
            {q && (
              <button type="button" aria-label="清除" onClick={() => setQ('')} className="text-ink/35 hover:text-ink">
                <X className="h-3 w-3" />
              </button>
            )}
          </label>
          <button
            type="button"
            aria-label="筛选"
            title="筛选"
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((v) => !v)}
            className={clsx(
              'relative flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[#E9E6DF]',
              filterOpen || source || highOnly ? 'text-teal' : 'text-ink/45'
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {(source || highOnly) && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-teal" />}
          </button>
        </div>
        {filterOpen && (
          <div className="mt-2 space-y-2 px-1">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['', '全部来源'],
                  ['DEVICE', '设备'],
                  ['FILE_IMPORT', 'CSV'],
                  ['SIMULATION', '仿真']
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" className={chip(source === k)} onClick={() => setSource(k)}>
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className={chip(highOnly)} onClick={() => setHighOnly((v) => !v)}>
              仅高风险
            </button>
          </div>
        )}
      </div>
      {filtering && !sessions.length && <p className="px-3 py-1 text-[12px] text-ink/40">没有匹配的会话</p>}
      {err && <p className="px-3 text-[12px] text-err">{err}</p>}
      {running.length > 0 && (
        <div>
          <p className="px-3 pb-1 text-[11px] text-ink/40">进行中</p>
          <ul className="space-y-0.5">
            {running.map((s) => (
              <Row key={s.sessionId} s={s} active={isActive(s.sessionId)} onPick={pick(s.sessionId)} onAction={act} live={liveState(s, deviceOnline)} />
            ))}
          </ul>
        </div>
      )}
      {pinnedList.length > 0 && (
        <div>
          <p className="px-3 pb-1 text-[11px] text-ink/40">已标记</p>
          <ul className="space-y-0.5">
            {pinnedList.map((s) => (
              <Row key={s.sessionId} s={s} active={isActive(s.sessionId)} onPick={pick(s.sessionId)} onAction={act} live={liveState(s, deviceOnline)} />
            ))}
          </ul>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.key}>
          <p className="px-3 pb-1 text-[11px] text-ink/40">{g.key}</p>
          <ul className="space-y-0.5">
            {g.items.map((s) => (
              <Row key={s.sessionId} s={s} active={isActive(s.sessionId)} onPick={pick(s.sessionId)} onAction={act} live={liveState(s, deviceOnline)} />
            ))}
          </ul>
        </div>
      ))}
      <Link
        href="/history?scope=archived"
        onClick={onNavigate}
        className="flex items-center gap-2 px-3 py-1.5 text-[12px] text-ink/40 transition-colors hover:text-ink"
      >
        <Archive className="h-3.5 w-3.5" />
        已归档
      </Link>
    </div>
  )
}
