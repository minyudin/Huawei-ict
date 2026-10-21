'use client'
// =============================================================================
// 会话记录 (/history) — every session, each day's summary and the trend over 7 / 30 days. No cards.
//   全部会话: status filter, "仅我的" for researchers / admins, a hairline list (a row opens the session — live
//            while it runs, the report once over; replay / delete appear on hover), minimal paging;
//   日报:     a day picker, the day's figures, key findings and sessions;
//   趋势:     7 / 30 days, figures and one chart (sessions as bars, average / peak risk and fatigue as lines).
// Keeps everything the classic page did except "设为当前" — opening a session now makes it current.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import type { SessionDetail, SessionStatus, TrendPoint } from '@/lib/types'
import { RenameInput } from '@/components/workspace/SessionList'
import { useApi } from '@/hooks/useApi'
import RiskSpark from '@/components/workspace/RiskSpark'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { duration, pct, today } from '@/lib/format'
import { confirmDialog, EmptyState, ErrorState, LoadingState, PageHeading, RiskText, Section, SkeletonList, Stat, Stats, StatusText, TextTabs } from '@/components/workspace/ui'
import { sessionHref, sessionName, shortId, spoken, timeOf, useWorkspace } from '@/components/workspace/context'
import { C } from '@/components/workspace/palette'

type View = 'sessions' | 'daily' | 'trend'

const STATUS_FILTER: { key: SessionStatus | ''; label: string }[] = [
  { key: '', label: '全部' },
  { key: 'RUNNING', label: '进行中' },
  { key: 'PAUSED', label: '已暂停' },
  { key: 'FINISHED', label: '已结束' },
  { key: 'CREATED', label: '待开始' },
  { key: 'CANCELLED', label: '已取消' },
  { key: 'ERROR', label: '异常' }
]

type Scope = 'active' | 'pinned' | 'archived'
const SCOPES: { key: Scope; label: string }[] = [
  { key: 'active', label: '未归档' },
  { key: 'pinned', label: '已标记' },
  { key: 'archived', label: '已归档' }
]

function dateTimeShort(v?: string | null) {
  if (!v) return '—'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getMonth() + 1}月${d.getDate()}日 ${timeOf(v)}`
}

// ---------------------------------------------------------------- 全部会话
function SessionsView() {
  const { user } = useAuth()
  const router = useRouter()
  const { sessionId, setSessionId } = useCurrentSession()
  const { bumpSessions } = useWorkspace()
  const [status, setStatus] = useState<SessionStatus | ''>('')
  const [page, setPage] = useState(1)
  const [onlyMine, setOnlyMine] = useState(true)
  const [scope, setScope] = useState<Scope>('active')
  const [editing, setEditing] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const userOnly = user?.role === 'USER'

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('scope')
    if (q === 'archived' || q === 'pinned') setScope(q)
  }, [])

  const list = useApi(
    () =>
      api.sessions.list({
        page,
        pageSize: 20,
        status: status || undefined,
        userId: userOnly || onlyMine ? user?.userId : undefined,
        pinned: scope === 'pinned' ? true : undefined,
        archived: scope === 'archived'
      }),
    [page, status, onlyMine, scope, user?.userId]
  )
  const recs = asList<SessionDetail>(list.data)
  const pages = (list.data as { pages?: number } | undefined)?.pages || 1
  const total = (list.data as { total?: number } | undefined)?.total

  const flag = async (s: SessionDetail, body: { title?: string; pinned?: boolean; archived?: boolean }) => {
    setErr(null)
    try {
      await api.sessions.update(s.sessionId, body)
      bumpSessions()
      void list.reload()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const remove = async (s: SessionDetail) => {
    if (!(await confirmDialog({ title: `删除会话 ${shortId(s.sessionId)}？`, body: '删除后无法恢复。', confirmText: '删除', danger: true }))) return
    setErr(null)
    try {
      await api.sessions.remove(s.sessionId)
      if (sessionId === s.sessionId) setSessionId(null)
      bumpSessions()
      void list.reload()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <>
      <div data-reveal className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
          {STATUS_FILTER.map((f) => (
            <button
              key={f.key || 'all'}
              type="button"
              onClick={() => {
                setPage(1)
                setStatus(f.key)
              }}
              className={clsx('transition-colors', status === f.key ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink')}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-5 text-[13px] text-ink-3">
          <span className="flex gap-4">
            {SCOPES.map((x) => (
              <button
                key={x.key}
                type="button"
                onClick={() => {
                  setPage(1)
                  setScope(x.key)
                }}
                className={clsx('transition-colors', scope === x.key ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink')}
              >
                {x.label}
              </button>
            ))}
          </span>
          {!userOnly && (
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(e) => {
                  setPage(1)
                  setOnlyMine(e.target.checked)
                }}
                className="h-3.5 w-3.5 accent-teal"
              />
              仅我的
            </label>
          )}
          {typeof total === 'number' && <span className="tabular-nums">{total} 次</span>}
        </div>
      </div>

      {err && <ErrorState message={err} />}
      {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
      {list.loading && !list.data && <SkeletonList rows={6} />}
      {list.data && recs.length === 0 && <EmptyState art="session" title="没有符合条件的会话" hint="换一个筛选条件，或者在左侧开始一次监测。" />}

      {recs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead>
              <tr className="whitespace-nowrap border-b border-rule text-[12px] text-ink-3">
                <th className="py-2.5 pr-4 font-normal">会话</th>
                <th className="py-2.5 pr-4 font-normal">状态</th>
                <th className="py-2.5 pr-4 font-normal">开始</th>
                <th className="py-2.5 pr-4 text-right font-normal">时长</th>
                <th className="py-2.5 pr-4 text-right font-normal">疲劳概率</th>
                <th className="py-2.5 pr-4 font-normal">风险</th>
                <th className="py-2.5 pr-4 font-normal">走势</th>
                <th className="w-52 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {recs.map((s) => (
                <tr
                  key={s.sessionId}
                  onClick={() => editing !== s.sessionId && router.push(sessionHref(s))}
                  className="group cursor-pointer transition-colors hover:bg-g-100"
                >
                  <td className="py-3 pr-4">
                    {editing === s.sessionId ? (
                      <RenameInput
                        s={s}
                        className="max-w-[220px]"
                        onDone={(title) => {
                          setEditing(null)
                          if (title !== null) void flag(s, { title })
                        }}
                      />
                    ) : (
                      <span className="text-[14px] text-ink">{sessionName(s)}</span>
                    )}
                    <span className="ml-2 tabular-nums text-ink-3">{shortId(s.sessionId)}</span>
                    {s.pinned && <Flag aria-label="已标记" className="ml-2 inline h-3 w-3 fill-teal align-[-1px] text-teal" />}
                    {s.sourceType === 'SIMULATION' && <span className="ml-2 whitespace-nowrap text-[11px] text-ink-3">仿真</span>}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    <StatusText status={s.status} />
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 tabular-nums text-ink-3">{dateTimeShort(s.startTime || s.createdAt)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-ink">{duration(s.durationSeconds)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-ink">{pct(s.latestFatigueProbability, 0)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    <RiskText score={s.latestRiskScore} />
                  </td>
                  <td className="py-3 pr-4">
                    <RiskSpark sessionId={String(s.sessionId)} enabled={s.status !== 'CREATED' && s.status !== 'CANCELLED'} />
                  </td>
                  <td className="py-3 text-right">
                    <span className="inline-flex gap-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      {s.status === 'FINISHED' && (
                        <Link
                          href={`/s/${s.sessionId}/replay`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-ink-3 transition-colors hover:text-ink"
                        >
                          回放
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditing(s.sessionId)
                        }}
                        className="text-ink-3 transition-colors hover:text-ink"
                      >
                        重命名
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void flag(s, { pinned: !s.pinned })
                        }}
                        className="text-ink-3 transition-colors hover:text-ink"
                      >
                        {s.pinned ? '取消标记' : '标记'}
                      </button>
                      {(s.archived || (s.status !== 'RUNNING' && s.status !== 'PAUSED')) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            void flag(s, { archived: !s.archived })
                          }}
                          className="text-ink-3 transition-colors hover:text-ink"
                        >
                          {s.archived ? '恢复' : '归档'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void remove(s)
                        }}
                        className="text-ink-3 transition-colors hover:text-err"
                      >
                        删除
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list.data && pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-[13px]">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="text-ink-3 transition-colors hover:text-ink disabled:text-ink-4"
          >
            ← 上一页
          </button>
          <span className="tabular-nums text-ink-3">
            第 {page} 页，共 {pages} 页
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="text-ink-3 transition-colors hover:text-ink disabled:text-ink-4"
          >
            下一页 →
          </button>
        </div>
      )}
    </>
  )
}

// ---------------------------------------------------------------- 日报
function shiftDate(d: string, days: number) {
  const t = new Date(`${d}T00:00:00`)
  t.setDate(t.getDate() + days)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

/** a session across midnight only counts its share of the day; the full length stays in the tooltip */
function DayDuration({ s }: { s: SessionDetail & { durationInDaySeconds?: number | null } }) {
  const inDay = s.durationInDaySeconds
  const cross = typeof inDay === 'number' && typeof s.durationSeconds === 'number' && s.durationSeconds - inDay > 1
  return (
    <span className="tabular-nums text-ink-3" title={cross ? `跨天会话，总时长 ${duration(s.durationSeconds)}` : undefined}>
      {cross ? (
        <>
          <span className="mr-1.5 text-[12px] text-ink-3">当天</span>
          {duration(inDay)}
        </>
      ) : (
        duration(s.durationSeconds)
      )}
    </span>
  )
}

function DailyView() {
  const { user } = useAuth()
  const [date, setDate] = useState(today())
  const daily = useApi(() => (user ? api.reports.daily(user.userId, date) : null), [user?.userId, date])
  const d = daily.data
  const sessions = asList<SessionDetail>(d?.sessions)
  const findings = Array.isArray(d?.keyFindings) ? (d!.keyFindings as string[]) : []
  const isToday = date === today()
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

  return (
    <div className="space-y-12">
      <div data-reveal className="flex flex-wrap items-center gap-3">
        <button type="button" aria-label="前一天" onClick={() => setDate((x) => shiftDate(x, -1))} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-g-150 hover:text-ink">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <input
          type="date"
          value={date}
          max={today()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-8 rounded-full border border-rule bg-white px-3 text-[13px] tabular-nums text-ink outline-none focus:border-ink/30"
        />
        <button
          type="button"
          aria-label="后一天"
          disabled={isToday}
          onClick={() => setDate((x) => shiftDate(x, 1))}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-g-150 hover:text-ink disabled:text-ink-4 disabled:hover:bg-transparent"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        {!isToday && (
          <button type="button" onClick={() => setDate(today())} className="text-[13px] text-ink-3 transition-colors hover:text-ink">
            回到今天
          </button>
        )}
      </div>

      {daily.error && !d && <ErrorState message={daily.error.message} onRetry={daily.reload} />}
      {daily.loading && !d && <LoadingState />}

      {d && (
        <>
          <Stats>
            <Stat label="监测次数" value={num(d.sessionCount) ?? 0} unit="次" />
            <Stat label="总时长" value={num(d.totalDurationSeconds) ? spoken(d.totalDurationSeconds) : '—'} />
            <Stat label="平均风险" value={num(d.averageRisk) !== null ? Math.round(d.averageRisk as number) : '—'} />
            <Stat
              label="最高风险"
              value={num(d.maxRisk) !== null ? Math.round(d.maxRisk as number) : '—'}
              tone={(num(d.maxRisk) ?? 0) >= 60 ? 'alert' : 'default'}
            />
          </Stats>
          <Stats cols={3}>
            <Stat label="平均疲劳概率" value={pct(d.averageFatigueProbability, 0)} />
            <Stat label="高风险事件" value={num(d.highRiskEvents) ?? 0} unit="次" />
            <Stat label="干预" value={num(d.interventionCount) ?? 0} unit="次" />
          </Stats>

          {findings.length > 0 && (
            <Section title="当天发现">
              <ol className="space-y-3">
                {findings.map((f, i) => (
                  <li key={i} className="grid grid-cols-[32px_1fr] gap-3 text-[14px] leading-relaxed">
                    <span className="pt-0.5 text-[12px] tabular-nums text-teal">{String(i + 1).padStart(2, '0')}</span>
                    <span className="text-ink-2">{f}</span>
                  </li>
                ))}
              </ol>
            </Section>
          )}

          <Section title="当天的会话" meta={sessions.length ? `${sessions.length} 次` : undefined}>
            {sessions.length === 0 ? (
              <p className="text-[13px] text-ink-3">这一天没有监测记录。</p>
            ) : (
              <ul className="divide-y divide-rule">
                {sessions.map((s) => (
                  <li key={s.sessionId}>
                    <Link href={sessionHref(s)} className="flex items-center gap-5 py-3 text-[13px] transition-colors hover:bg-g-100">
                      <span className="w-12 tabular-nums text-ink-3">{timeOf(s.startTime || s.createdAt)}</span>
                      <span className="flex-1 text-[14px] text-ink">
                        {sessionName(s)}
                        <span className="ml-2 text-[13px] tabular-nums text-ink-3">{shortId(s.sessionId)}</span>
                      </span>
                      <DayDuration s={s} />
                      <span className="w-24 text-right">
                        <RiskText score={s.latestRiskScore} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- 趋势
function DailyTrendChart({ points, height = 260 }: { points: TrendPoint[]; height?: number }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const PAD = { l: 34, r: 34, t: 14, b: 26 }
  const plotW = Math.max(0, w - PAD.l - PAD.r)
  const plotH = height - PAD.t - PAD.b
  const n = points.length
  const band = n ? plotW / n : 0
  const xc = (i: number) => PAD.l + band * (i + 0.5)
  const yR = (v: number) => PAD.t + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH
  const maxCount = Math.max(1, ...points.map((p) => (typeof p.sessionCount === 'number' ? p.sessionCount : 0)))
  const yC = (v: number) => PAD.t + plotH - (v / maxCount) * plotH * 0.85
  const barW = Math.max(3, Math.min(16, band * 0.42))
  const every = Math.max(1, Math.ceil(n / 8))

  const path = (pick: (p: TrendPoint) => number | null | undefined) => {
    let d = ''
    let pen = false
    points.forEach((p, i) => {
      const v = pick(p)
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        pen = false
        return
      }
      d += `${pen ? 'L' : 'M'}${xc(i).toFixed(1)} ${yR(v).toFixed(1)} `
      pen = true
    })
    return d.trim()
  }

  return (
    <div ref={wrapRef} className="w-full">
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label="每日风险与疲劳趋势">
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={PAD.l + plotW} y1={yR(v)} y2={yR(v)} stroke={C.ink} strokeOpacity={v === 0 ? 0.12 : 0.06} />
              <text x={PAD.l - 8} y={yR(v)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill={C.ink} fillOpacity="0.38">
                {v}
              </text>
            </g>
          ))}
          <text x={PAD.l + plotW + 8} y={yC(maxCount)} dominantBaseline="middle" fontSize="11" fill={C.ink} fillOpacity="0.38">
            {maxCount}次
          </text>
          {points.map((p, i) =>
            typeof p.sessionCount === 'number' && p.sessionCount > 0 ? (
              <rect key={`b${i}`} x={xc(i) - barW / 2} y={yC(p.sessionCount)} width={barW} height={yC(0) - yC(p.sessionCount)} rx={2} fill={C.g250}>
                <title>{`${p.date} · ${p.sessionCount} 次`}</title>
              </rect>
            ) : null
          )}
          <path d={path((p) => p.maxRisk)} fill="none" stroke={C.risk} strokeWidth="1.4" strokeDasharray="4 4" />
          <path d={path((p) => (typeof p.averageFatigueProbability === 'number' ? p.averageFatigueProbability * 100 : null))} fill="none" stroke={C.teal700} strokeWidth="1.6" />
          <path d={path((p) => p.averageRisk)} fill="none" stroke={C.teal} strokeWidth="2" />
          {points.map((p, i) =>
            typeof p.averageRisk === 'number' ? <circle key={`c${i}`} cx={xc(i)} cy={yR(p.averageRisk)} r="2.5" fill={C.teal} /> : null
          )}
          {points.map((p, i) =>
            i % every === 0 || i === n - 1 ? (
              <text key={`t${i}`} x={xc(i)} y={height - 6} textAnchor="middle" fontSize="11" fill={C.ink} fillOpacity="0.38">
                {String(p.date).slice(5).replace('-', '/')}
              </text>
            ) : null
          )}
        </svg>
      )}
    </div>
  )
}

function TrendView() {
  const { user } = useAuth()
  const [range, setRange] = useState<'7d' | '30d'>('7d')
  const trend = useApi(() => (user ? api.reports.trend(user.userId, range) : null), [user?.userId, range])
  const pts = [...asList<TrendPoint>(trend.data)].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const count = pts.reduce((s, p) => s + (typeof p.sessionCount === 'number' ? p.sessionCount : 0), 0)
  const dur = pts.reduce((s, p) => s + (typeof p.totalDurationSeconds === 'number' ? p.totalDurationSeconds : 0), 0)
  const weighted = pts.filter((p) => typeof p.averageRisk === 'number' && (p.sessionCount ?? 0) > 0)
  const avgRisk = weighted.length
    ? weighted.reduce((s, p) => s + (p.averageRisk as number) * (p.sessionCount as number), 0) / Math.max(1, weighted.reduce((s, p) => s + (p.sessionCount as number), 0))
    : null
  const peak = pts.reduce<number | null>((m, p) => (typeof p.maxRisk === 'number' ? Math.max(m ?? 0, p.maxRisk) : m), null)

  return (
    <div className="space-y-12">
      <div data-reveal className="flex gap-5 text-[13px]">
        {(['7d', '30d'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            className={clsx('relative pb-1 transition-colors', range === r ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink')}
          >
            {r === '7d' ? '近 7 天' : '近 30 天'}
            {range === r && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-ink" />}
          </button>
        ))}
      </div>

      {trend.error && !trend.data && <ErrorState message={trend.error.message} onRetry={trend.reload} />}
      {trend.loading && !trend.data && <LoadingState />}

      {trend.data && (
        <>
          <Stats>
            <Stat label="监测次数" value={count} unit="次" />
            <Stat label="总时长" value={dur ? spoken(dur) : '—'} />
            <Stat label="平均风险" value={avgRisk !== null ? Math.round(avgRisk) : '—'} />
            <Stat label="最高风险" value={peak !== null ? Math.round(peak) : '—'} tone={(peak ?? 0) >= 60 ? 'alert' : 'default'} />
          </Stats>

          <Section
            title="每日趋势"
            meta={
              <span className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5"><span className="h-[2px] w-3 bg-teal" />平均风险</span>
                <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t-[1.5px] border-dashed border-risk" />最高风险</span>
                <span className="flex items-center gap-1.5"><span className="h-[2px] w-3 bg-teal-700" />平均疲劳概率</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-g-250" />监测次数</span>
              </span>
            }
          >
            {pts.length ? <DailyTrendChart points={pts} /> : <p className="text-[13px] text-ink-3">这段时间没有监测数据。</p>}
          </Section>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- page
export default function HistoryPage() {
  const [view, setView] = useState<View>('sessions')
  return (
    <>
      <PageHeading title="会话记录" subtitle="每一次监测、每天的汇总，以及一段时间的趋势。" />
      <TextTabs
        tabs={[
          { key: 'sessions' as const, label: '全部会话' },
          { key: 'daily' as const, label: '日报' },
          { key: 'trend' as const, label: '趋势' }
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'sessions' && <SessionsView />}
      {view === 'daily' && <DailyView />}
      {view === 'trend' && <TrendView />}
    </>
  )
}
