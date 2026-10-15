'use client'
// =============================================================================
// Overview (/dashboard) — console-style home. Top to bottom: heading with the primary actions, a service status
// strip, the muscle-status hero (front-view body as the centre visual, right/left erector spinae figures on either
// side, risk underneath), today's figures, recent sessions next to a to-do list, and today / last-7-days activity.
// No cards: sections are separated by hairlines and spacing only.
// =============================================================================
import Link from 'next/link'
import clsx from 'clsx'
import { api, asList } from '@/lib/api'
import type { Baseline, ChannelType, Device, FatigueStage, FeatureSet, RiskLevel, SessionDetail, SignalQuality } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { STAGE_META, pct } from '@/lib/format'
import {
  ArrowLink,
  Bar,
  ButtonLink,
  ErrorState,
  RISK_DOT,
  RiskText,
  Section,
  Stat,
  Stats,
  StatusText,
  riskLevelOf
} from '@/components/workspace/ui'
import BodyFigure, { RING, ringPoint } from '@/components/workspace/BodyFigure'
import { clock, sessionHref, sessionName, shortId, timeOf } from '@/components/workspace/context'

const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null
const LEFT_CH: ChannelType[] = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6']
const RIGHT_CH: ChannelType[] = ['CH7', 'CH8', 'CH9', 'CH10', 'CH11', 'CH12']
const SOURCE_LABEL: Record<string, string> = { SIMULATION: '仿真', DEVICE: '设备', FILE_IMPORT: 'CSV', REPLAY: '回放' }

const num = (v: number | null | undefined, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—')
const uv = (mv: number | null | undefined) => (typeof mv === 'number' ? num(mv * 1000) : '—')

function sideSqi(q: SignalQuality | null | undefined, chs: ChannelType[]) {
  const v = chs.map((c) => q?.perChannel?.[c]?.sqi).filter((x): x is number => typeof x === 'number')
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

// ------------------------------------------------------------------ hero: body + callouts
// Layout units: an 880 × 520 canvas (scales with the column). The front-view body (viewBox 40 90 650 1265) is
// drawn at 0.4× in the middle; callouts sit in 250-unit columns on either side with elbow leader lines, like the
// landing figure. Anatomical convention: the subject's right is on the viewer's left.
const W = 880
const H = 520
const BODY = { x: 310, y: 7, s: 0.4 }
const at = (x: number, y: number): [number, number] => [BODY.x + (x - 40) * BODY.s, BODY.y + (y - 90) * BODY.s]
const COL = 250
// leader lines end on the patch, the waist ring or the tinted obliques, converging like the landing figure's callouts
const ringAt = (x: number, back = false) => at(...ringPoint(x, back))

interface Callout {
  key: string
  side: 'left' | 'right'
  anchor: [number, number]
  y: number
  title: string
  sub?: string
  hero?: React.ReactNode
  rows: [string, React.ReactNode][]
  foot?: React.ReactNode
}

function linePoints(c: Callout) {
  const [ax, ay] = c.anchor
  const dir = c.side === 'left' ? -1 : 1
  const edge = c.side === 'left' ? COL : W - COL
  return `${ax},${ay} ${ax + dir * 18},${ay} ${edge - dir * 14},${c.y} ${edge},${c.y}`
}

function CalloutBody({ c }: { c: Callout }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">{c.title}</p>
        {c.sub && <p className="text-[11px] text-ink/40">{c.sub}</p>}
      </div>
      {c.hero}
      <dl className="mt-1.5">
        {c.rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-b border-[#EAE7DF] py-1.5 text-[12px]">
            <dt className="text-ink/50">{k}</dt>
            <dd className="tabular-nums text-[13px] text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {c.foot && <div className="mt-2">{c.foot}</div>}
    </div>
  )
}

function Unit({ v, u }: { v: string; u: string }) {
  return (
    <>
      {v}
      {v !== '—' && <span className="ml-0.5 text-[11px] text-ink/40">{u}</span>}
    </>
  )
}

function MuscleHero({
  session,
  features,
  quality,
  riskScore,
  riskLevel,
  fatigue,
  stage,
  confidence,
  modelVersion,
  live
}: {
  session: SessionDetail | null
  features: FeatureSet | null | undefined
  quality: SignalQuality | null | undefined
  riskScore: number | null | undefined
  riskLevel: RiskLevel | null
  fatigue: number | null | undefined
  stage?: FatigueStage | null
  confidence?: number | null
  modelVersion?: string | null
  live: boolean
}) {
  const rSqi = sideSqi(quality, RIGHT_CH)
  const lSqi = sideSqi(quality, LEFT_CH)
  const callouts: Callout[] = [
    {
      key: 'ai',
      side: 'left',
      anchor: ringAt(RING.cx - 36, true),
      y: 24,
      title: 'AI 判断',
      sub: modelVersion ?? undefined,
      rows: [
        ['疲劳阶段', stage ? STAGE_META[stage]?.text ?? stage : '—'],
        ['置信度', pct(confidence)],
        ['疲劳概率', pct(fatigue)]
      ]
    },
    {
      key: 'right',
      side: 'left',
      anchor: at(284, 525),
      y: 196,
      title: '右侧竖脊肌',
      sub: 'CH7–CH12',
      rows: [
        ['RMS', <Unit key="r" v={uv(features?.rmsRight)} u="µV" />],
        ['MDF', <Unit key="m" v={num(features?.mdfRight)} u="Hz" />],
        ['信号质量', num(rSqi, 0)]
      ],
      foot: <Bar value={rSqi} ticks={[40, 70]} />
    },
    {
      key: 'signal',
      side: 'left',
      anchor: ringAt(RING.cx - 70),
      y: 376,
      title: '信号质量',
      sub: quality?.level ?? undefined,
      rows: [
        ['整体 SQI', num(quality?.sqi, 0)],
        ['良好电极', typeof quality?.goodChannels === 'number' ? `${quality.goodChannels} / ${quality.totalChannels ?? 12}` : '—'],
        ['工频噪声', num(quality?.powerlineNoise, 3)],
        ['运动伪迹', quality ? (quality.motionArtifact ? '有' : '无') : '—']
      ]
    },
    {
      key: 'risk',
      side: 'right',
      anchor: ringAt(RING.cx + 36, true),
      y: 24,
      title: '疲劳风险',
      sub: live ? '实时' : '最近一次',
      hero: (
        <div className="mt-1.5 flex items-baseline gap-3">
          <span className="text-[34px] leading-none tabular-nums text-ink">{typeof riskScore === 'number' ? Math.round(riskScore) : '—'}</span>
          <RiskText level={riskLevel} score={null} />
        </div>
      ),
      rows: [['左右对称性', num(features?.symmetryIndex, 2)]]
    },
    {
      key: 'left',
      side: 'right',
      anchor: at(444, 525),
      y: 196,
      title: '左侧竖脊肌',
      sub: 'CH1–CH6',
      rows: [
        ['RMS', <Unit key="r" v={uv(features?.rmsLeft)} u="µV" />],
        ['MDF', <Unit key="m" v={num(features?.mdfLeft)} u="Hz" />],
        ['信号质量', num(lSqi, 0)]
      ],
      foot: <Bar value={lSqi} ticks={[40, 70]} />
    },
    {
      key: 'session',
      side: 'right',
      anchor: ringAt(RING.cx + 70),
      y: 376,
      title: '会话',
      sub: session ? shortId(session.sessionId) : undefined,
      rows: [
        ['状态', session ? <StatusText key="st" status={session.status} /> : '—'],
        ['时长', clock(session?.durationSeconds)],
        ['来源', SOURCE_LABEL[session?.sourceType ?? ''] ?? '—']
      ],
      foot: session ? <ArrowLink href={sessionHref(session)}>{live ? '实时视图' : '查看报告'}</ArrowLink> : undefined
    }
  ]

  const figure = (
    <>
      <span className="absolute left-0 top-0 text-[11px] text-ink/35">右 R</span>
      <span className="absolute right-0 top-0 text-[11px] text-ink/35">左 L</span>
      <BodyFigure level={riskLevel} live={live} />
    </>
  )

  return (
    <div data-reveal>
      {/* md+: body with leader-line callouts */}
      <div className="relative hidden aspect-[880/520] md:block">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
          {callouts.map((c) => (
            <polyline key={c.key} points={linePoints(c)} fill="none" stroke="#94D4C6" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <div className="absolute" style={{ left: `${(BODY.x / W) * 100}%`, top: `${(BODY.y / H) * 100}%`, width: `${((650 * BODY.s) / W) * 100}%` }}>
          {figure}
        </div>
        {callouts.map((c) => (
          <span
            key={`dot-${c.key}`}
            aria-hidden
            className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal ring-4 ring-[#FBFAF7]"
            style={{ left: `${(c.anchor[0] / W) * 100}%`, top: `${(c.anchor[1] / H) * 100}%` }}
          />
        ))}
        {callouts.map((c) => (
          <div
            key={c.key}
            className="absolute"
            style={{
              top: `${((c.y - 12) / H) * 100}%`,
              width: `${(COL / W) * 100}%`,
              ...(c.side === 'left' ? { left: 0 } : { right: 0 })
            }}
          >
            <CalloutBody c={c} />
          </div>
        ))}
      </div>

      {/* small screens: figure then the same callouts stacked */}
      <div className="md:hidden">
        <div className="relative mx-auto w-[180px]">{figure}</div>
        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          {callouts.map((c) => (
            <CalloutBody key={c.key} c={c} />
          ))}
        </div>
      </div>

      <p className="mt-4 text-[12px] text-ink/40">
        腰部环线表示贴在背侧 L4–L5 的 12 通道贴片（虚线为背侧），腹斜肌颜色随风险等级变化；人体按解剖方位显示，受试者右侧在画面左边。
      </p>
    </div>
  )
}

// ------------------------------------------------------------------ recent sessions
function RecentSessions({ sessions }: { sessions: SessionDetail[] }) {
  return (
    <Section title="最近会话" actions={<ArrowLink href="/history">全部</ArrowLink>}>
      {sessions.length === 0 ? (
        <p className="border-t border-[#EAE7DF] py-6 text-[13px] text-ink/45">还没有会话。</p>
      ) : (
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-y border-[#EAE7DF] text-[12px] text-ink/45">
              <th className="py-2 font-normal">会话</th>
              <th className="py-2 font-normal">开始</th>
              <th className="hidden py-2 font-normal sm:table-cell">时长</th>
              <th className="hidden py-2 font-normal sm:table-cell">来源</th>
              <th className="py-2 font-normal">风险</th>
              <th className="py-2 text-right font-normal">状态</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.sessionId} className="border-b border-[#EAE7DF] transition-colors hover:bg-[#F5F3EE]">
                <td className="py-2.5">
                  <Link href={sessionHref(s)} className="text-ink hover:text-teal">
                    {sessionName(s)} <span className="text-ink/40">{shortId(s.sessionId)}</span>
                  </Link>
                </td>
                <td className="py-2.5 tabular-nums text-ink/60">{timeOf(s.startTime || s.createdAt)}</td>
                <td className="hidden py-2.5 tabular-nums text-ink/60 sm:table-cell">{clock(s.durationSeconds)}</td>
                <td className="hidden py-2.5 text-ink/60 sm:table-cell">{SOURCE_LABEL[s.sourceType ?? ''] ?? '—'}</td>
                <td className="py-2.5">
                  <RiskText level={s.latestRiskLevel} score={s.latestRiskScore} />
                </td>
                <td className="py-2.5 text-right">
                  <StatusText status={s.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

// ------------------------------------------------------------------ to-do
interface Todo {
  text: string
  href: string
  tone: 'todo' | 'alert'
}

function TodoList({ items, ready }: { items: Todo[]; ready: boolean }) {
  return (
    <Section title="待办" meta={ready ? (items.length ? `${items.length} 项` : '已就绪') : undefined}>
      <ul className="border-t border-[#EAE7DF]">
        {ready && items.length === 0 && (
          <li className="flex items-center gap-2 border-b border-[#EAE7DF] py-2.5 text-[13px] text-ink/60">
            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
            设备、基线和今日监测都已就绪
          </li>
        )}
        {items.map((t) => (
          <li key={t.text} className="border-b border-[#EAE7DF]">
            <Link href={t.href} className="group flex items-center gap-2 py-2.5 text-[13px] text-ink/75 hover:text-ink">
              <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', t.tone === 'alert' ? 'bg-[#B8625C]' : 'bg-ink/30')} />
              <span className="flex-1">{t.text}</span>
              <span className="text-ink/30 transition-colors group-hover:text-teal">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

// ------------------------------------------------------------------ activity
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

function TodayTimeline({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const today = sessions.filter((s) => Date.parse(s.startTime || s.createdAt || '') >= dayStart)
  const pos = (ms: number) => Math.max(0, Math.min(100, ((ms - dayStart) / 86400000) * 100))

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between text-[12px]">
        <span className="text-ink/55">今天</span>
        <span className="text-ink/40">{today.length ? `${today.length} 次监测` : '还没有监测'}</span>
      </div>
      <div className="relative h-8">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#E4E0D6]" />
        {today.map((s) => {
          const start = Date.parse(s.startTime || s.createdAt || '')
          const end = s.status === 'RUNNING' ? now.getTime() : start + (s.durationSeconds ?? 0) * 1000
          const left = pos(start)
          const lv = riskLevelOf(null, s.latestRiskScore)
          return (
            <Link
              key={s.sessionId}
              href={sessionHref(s)}
              title={`${sessionName(s)} ${shortId(s.sessionId)} · ${timeOf(start)}${typeof s.latestRiskScore === 'number' ? ` · 风险 ${Math.round(s.latestRiskScore)}` : ''}`}
              className={clsx(
                'absolute top-1/2 h-3 min-w-[6px] -translate-y-1/2 rounded-full transition-opacity hover:opacity-75',
                lv ? RISK_DOT[lv] : 'bg-ink/25',
                s.status === 'RUNNING' && 'animate-pulse-dot'
              )}
              style={{ left: `${left}%`, width: `${Math.max(pos(end) - left, 0.5)}%` }}
            />
          )
        })}
        <span aria-hidden className="absolute inset-y-0 w-px bg-ink/50" style={{ left: `${pos(now.getTime())}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-ink/35">
        {['0', '6', '12', '18', '24'].map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
    </div>
  )
}

function WeekBars({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i))
  const stats = days.map((d) => {
    const own = sessions.filter((s) => {
      const t = Date.parse(s.startTime || s.createdAt || '')
      return Number.isFinite(t) && dayKey(new Date(t)) === dayKey(d)
    })
    const risks = own.map((s) => s.latestRiskScore).filter((x): x is number => typeof x === 'number')
    return { d, n: own.length, max: risks.length ? Math.max(...risks) : null }
  })
  const top = Math.max(1, ...stats.map((s) => s.n))
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between text-[12px]">
        <span className="text-ink/55">近 7 天</span>
        <span className="text-ink/40">柱高为监测次数，颜色为当天最高风险</span>
      </div>
      <div className="flex h-[52px] items-end gap-2">
        {stats.map(({ d, n, max }) => {
          const lv = riskLevelOf(null, max)
          return (
            <div key={dayKey(d)} className="flex flex-1 flex-col items-center justify-end" title={`${d.getMonth() + 1}/${d.getDate()} · ${n} 次${max !== null ? ` · 最高风险 ${Math.round(max)}` : ''}`}>
              <span
                className={clsx('w-full max-w-[28px] rounded-sm', n ? (lv ? RISK_DOT[lv] : 'bg-ink/25') : 'bg-[#EAE7DF]')}
                style={{ height: n ? `${Math.max(8, (n / top) * 52)}px` : '2px' }}
              />
            </div>
          )
        })}
      </div>
      <div className="mt-1 flex gap-2 text-[11px] tabular-nums text-ink/35">
        {stats.map(({ d }, i) => (
          <span key={dayKey(d)} className="flex-1 text-center">
            {i === 6 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`}
          </span>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ page
export default function HomePage() {
  const { user } = useAuth()
  const summary = useApi(() => api.dashboard.summary(), [], { interval: 10000, keepPrevious: true })
  const recent = useApi(
    () => api.sessions.list({ page: 1, pageSize: 30, userId: user?.role === 'USER' ? user.userId : undefined }),
    [user?.userId],
    { interval: 15000, keepPrevious: true }
  )
  const devices = useApi(() => api.devices.list(), [], { interval: 30000, keepPrevious: true })
  const baseline = useApi(() => (user ? api.users.baseline(user.userId) : null), [user?.userId])
  useRouteReady(settled(summary) && settled(recent))

  const s = summary.data
  const sessions = asList<SessionDetail>(recent.data)
  const running = sessions.find((x) => x.status === 'RUNNING') ?? null
  const latestId = s?.latestSession?.sessionId ?? null
  const target = running ?? sessions.find((x) => x.sessionId === latestId) ?? sessions[0] ?? null
  const targetId = target?.sessionId ?? null
  const isLive = target?.status === 'RUNNING'

  const analysis = useApi(() => (targetId ? api.sessions.analysisLatest(targetId) : null), [targetId], {
    interval: isLive ? 5000 : undefined,
    keepPrevious: true
  })
  const quality = useApi(() => (targetId ? api.sessions.signalQualityLatest(targetId) : null), [targetId], {
    interval: isLive ? 5000 : undefined,
    keepPrevious: true
  })

  // prefer the live socket when the target is the session the workspace is subscribed to
  const { sessionId: currentId } = useCurrentSession()
  const live = useLive()
  const onSocket = isLive && currentId === targetId
  const features = (onSocket && live.features) || analysis.data?.features
  const sqi = (onSocket && live.signalQuality) || quality.data
  const riskScore = (onSocket ? live.risk?.riskScore : undefined) ?? target?.latestRiskScore ?? null
  const riskLevel = riskLevelOf((onSocket && live.risk?.riskLevel) || target?.latestRiskLevel, riskScore)
  const aiNow = ((onSocket && live.ai) || analysis.data || null) as { stage?: FatigueStage; confidence?: number; modelVersion?: string } | null
  const fatigue = (onSocket ? live.ai?.fatigueProbability : undefined) ?? analysis.data?.fatigueProbability ?? target?.latestFatigueProbability ?? null

  const deviceList = asList<Device>(devices.data)
  const online = deviceList.filter((d) => d.status === 'ONLINE')
  const todos: Todo[] = []
  if (devices.data !== undefined && deviceList.length === 0) todos.push({ text: '注册并绑定一台贴片设备', href: '/devices', tone: 'todo' })
  else if (devices.data !== undefined && online.length === 0) todos.push({ text: '设备全部离线，检查 Wi-Fi 和电量', href: '/devices', tone: 'alert' })
  if (baseline.data === null || (baseline.data && !(baseline.data as Baseline).baselineId))
    todos.push({ text: '建立个人基线，让风险评分更准确', href: '/baseline', tone: 'todo' })
  if (s && !s.todaySessions) todos.push({ text: '完成今天的第一次监测', href: '/start', tone: 'todo' })
  if (s?.todayHighRiskEvents) todos.push({ text: `今天有 ${s.todayHighRiskEvents} 次高风险提醒，查看会话`, href: '/history', tone: 'alert' })

  return (
    <>
      <div data-reveal className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[22px] font-medium text-ink">肌肉状态</h1>
          <span className="text-[12px] text-ink/45">
            {target ? `${sessionName(target)} ${shortId(target.sessionId)} · ${timeOf(target.startTime || target.createdAt)}` : '还没有监测会话'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <ButtonLink href="/start">开始监测</ButtonLink>
          <ButtonLink href="/history" variant="secondary">
            会话记录
          </ButtonLink>
        </div>
      </div>

      {summary.error && !s && (
        <div className="mb-10">
          <ErrorState message={summary.error.message} onRetry={summary.reload} />
        </div>
      )}

      <div className="space-y-14">
        <MuscleHero
          session={target}
          features={features}
          quality={sqi}
          riskScore={riskScore}
          riskLevel={riskLevel}
          fatigue={fatigue}
          stage={aiNow?.stage ?? null}
          confidence={aiNow?.confidence ?? null}
          modelVersion={aiNow?.modelVersion ?? s?.productionModel ?? null}
          live={isLive}
        />

        <Section title="今日概览">
          <Stats>
            <Stat label="进行中" value={s?.runningSessions ?? '—'} tone={s?.runningSessions ? 'live' : 'default'} />
            <Stat label="今日监测" value={s?.todaySessions ?? '—'} unit="次" />
            <Stat label="今日高风险" value={s?.todayHighRiskEvents ?? '—'} unit="次" tone={s?.todayHighRiskEvents ? 'alert' : 'default'} />
            <Stat label="在线设备" value={s ? `${s.onlineDevices ?? 0}` : '—'} unit={deviceList.length ? `/ ${deviceList.length} 台` : '台'} />
          </Stats>
        </Section>

        <div className="grid gap-12 md:grid-cols-[1fr_260px]">
          <RecentSessions sessions={sessions.slice(0, 6)} />
          <TodoList items={todos} ready={settled(summary) && settled(devices)} />
        </div>

        <Section title="活动">
          <div className="grid gap-10 md:grid-cols-2">
            <TodayTimeline sessions={sessions} />
            <WeekBars sessions={sessions} />
          </div>
        </Section>
      </div>
    </>
  )
}
