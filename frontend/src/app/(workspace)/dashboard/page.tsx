'use client'
// =============================================================================
// Overview (/dashboard) — one full-viewport instrument panel, no scrolling from 1280px.
//   header   : session, data source, service health, clock, primary actions
//   KPI rail : eight numbers for the session in focus
//   left     : 01 risk score · factor decomposition · reasons · fatigue stage ladder · model
//   centre   : the back-view body on the landing gradient (OverviewFigure) with the gauge and 12 channel read-outs
//   right    : 02 risk evolution · 03 MDF · 04 RMS · 05 electrode quality · 06 baseline / device
//   bottom   : 7 days · today 24 h · recent alerts · interventions & to-dos
// Every number comes from the backend (REST, or the shared WebSocket when the focused session is the live one).
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { gsap } from 'gsap'
import { api, asList } from '@/lib/api'
import type {
  AnalysisSummary,
  AnalysisWindow,
  Baseline,
  BaselineComparison,
  Device,
  FatigueStage,
  Intervention,
  RiskEvent,
  RiskFactor,
  RiskLatest,
  RiskLevel,
  RiskTimelinePoint,
  SessionDetail
} from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { DISCLAIMER, RISK_FACTOR_TEXT, pct } from '@/lib/format'
import { ButtonLink, ErrorState, RISK_DOT, riskLevelOf } from '@/components/workspace/ui'
import { clock, sessionHref, sessionName, shortId, timeOf } from '@/components/workspace/context'
import OverviewFigure from '@/components/workspace/OverviewFigure'
import ParticlePatch from '@/components/site/ParticlePatch'
import '@/styles/site.css'

const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null
const SOURCE_LABEL: Record<string, string> = { SIMULATION: '仿真数据', DEVICE: '设备实测', FILE_IMPORT: 'CSV 导入', REPLAY: '回放' }
const LEVEL_TEXT: Record<RiskLevel, string> = { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险' }
const STAGES: { key: FatigueStage; text: string; color: string }[] = [
  { key: 'NORMAL', text: '正常', color: '#CFEBE5' },
  { key: 'STABLE', text: '稳定', color: '#94D4C6' },
  { key: 'MILD_FATIGUE', text: '轻度疲劳', color: '#50B9AF' },
  { key: 'FATIGUE_ACCUMULATION', text: '疲劳累积', color: '#2F7F78' },
  { key: 'HIGH_RISK', text: '高风险', color: '#B8625C' },
  { key: 'RECOVERY', text: '恢复', color: '#A6DB50' }
]
const SERVICES: [string, string][] = [
  ['mysql', 'MySQL'],
  ['redis', 'Redis'],
  ['pythonAi', 'AI 推理'],
  ['knowledge', '知识库']
]

type Win = AnalysisWindow & { stage?: FatigueStage; riskScore?: number; latencyMs?: number; elapsedSecond?: number }
type RiskNow = RiskLatest & { stage?: FatigueStage; reasons?: string[]; elapsedSecond?: number }
type Cmp = BaselineComparison & { hasBaseline?: boolean; current?: Record<string, number> }

const num = (v: number | null | undefined, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—')
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const changeOf = (xs: number[], n = 8) => {
  if (xs.length < n * 2) return null
  const a = mean(xs.slice(0, n))
  const b = mean(xs.slice(-n))
  return a && b !== null ? ((b - a) / a) * 100 : null
}
function thin<T>(xs: T[], n: number) {
  if (xs.length <= n) return xs
  const step = xs.length / n
  return Array.from({ length: n }, (_, i) => xs[Math.floor(i * step)]).concat([xs[xs.length - 1]])
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

function useCountUp(target: number | null) {
  const [shown, setShown] = useState<number | null>(target)
  useEffect(() => {
    if (target === null) return setShown(null)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(target)
    const o = { v: 0 }
    const tw = gsap.to(o, { v: target, duration: 1.4, ease: 'power3.out', onUpdate: () => setShown(Math.round(o.v)) })
    return () => {
      tw.kill()
    }
  }, [target])
  return shown
}

// ------------------------------------------------------------------ primitives
function Eyebrow({ n, title, meta }: { n: string; title: string; meta?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <p className="text-[11px] text-ink/45">
        <span className="mr-2 tabular-nums text-teal">{n}</span>
        <span className="tracking-[0.08em] text-ink/70">{title}</span>
      </p>
      {meta && <p className="truncate text-[10px] tabular-nums text-ink/40">{meta}</p>}
    </div>
  )
}

/** fixed-height sparkline; each series is drawn on a shared y range */
function Spark({ series, colors, height = 40, bands = [], range }: { series: number[][]; colors: string[]; height?: number; bands?: number[]; range?: [number, number] }) {
  const all = series.flat()
  const lo = range ? range[0] : Math.min(...all)
  const hi = range ? range[1] : Math.max(...all)
  const span = hi - lo || 1
  const y = (v: number) => height - ((v - lo) / span) * (height - 4) - 2
  if (!all.length) return <div className="flex items-center text-[11px] text-ink/35" style={{ height }}>还没有数据</div>
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden>
      {bands.map((b) => (
        <line key={b} x1={0} x2={100} y1={y(b)} y2={y(b)} stroke="#E4E0D6" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      ))}
      {series.map((s, si) => {
        const pts = s.map((v, i) => `${((i / Math.max(1, s.length - 1)) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(' ')
        return (
          <g key={si}>
            {si === 0 && <polygon points={`0,${height} ${pts} 100,${height}`} fill={colors[0]} fillOpacity={0.1} />}
            <polyline className="ov-spark" points={pts} fill="none" stroke={colors[si]} strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>
        )
      })}
    </svg>
  )
}

function Kpi({ label, value, unit, tone }: { label: string; value: React.ReactNode; unit?: string; tone?: 'risk' }) {
  return (
    <div className="ov-kpi min-w-0 border-l border-[#EAE7DF] px-4 first:border-l-0 first:pl-0">
      <p className="truncate text-[11px] text-ink/45">{label}</p>
      <p className={clsx('mt-1 truncate text-[20px] font-medium leading-none tabular-nums tracking-tight', tone === 'risk' ? 'text-[#9E4A44]' : 'text-ink')}>
        {value}
        {unit && value !== '—' && <span className="ml-1 text-[11px] font-normal text-ink/40">{unit}</span>}
      </p>
    </div>
  )
}

function Meter({ value, color = 'bg-teal' }: { value: number; color?: string }) {
  return (
    <span className="relative block h-[3px] w-full bg-[#ECE9E1]">
      <span className={clsx('absolute inset-y-0 left-0 transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  )
}

const dayKeyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

// ------------------------------------------------------------------ page
export default function HomePage() {
  const { user } = useAuth()
  const now = useNow()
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
  const scored = sessions.find((x) => typeof x.latestRiskScore === 'number')
  const target = running ?? scored ?? sessions.find((x) => x.sessionId === s?.latestSession?.sessionId) ?? sessions[0] ?? null
  const id = target?.sessionId ?? null
  const isLive = target?.status === 'RUNNING'
  const fast = { interval: isLive ? 5000 : undefined, keepPrevious: true }
  const slow = { interval: isLive ? 15000 : undefined, keepPrevious: true }

  const analysis = useApi(() => (id ? api.sessions.analysisLatest(id) : null), [id], fast)
  const quality = useApi(() => (id ? api.sessions.signalQualityLatest(id) : null), [id], fast)
  const riskNow = useApi(() => (id ? api.sessions.riskLatest(id) : null), [id], fast)
  const riskTl = useApi(() => (id ? api.sessions.riskTimeline(id) : null), [id], slow)
  const windows = useApi(() => (id ? api.sessions.analysis(id, { page: 1, pageSize: 1000 }) : null), [id], slow)
  const asum = useApi(() => (id ? api.sessions.analysisSummary(id) : null), [id], slow)
  const events = useApi(() => (id ? api.sessions.riskEvents(id) : null), [id], slow)
  const ivs = useApi(() => (id ? api.sessions.interventions(id) : null), [id], slow)
  const cmp = useApi(() => (id ? api.sessions.baselineComparison(id) : null), [id], slow)

  const { sessionId: currentId } = useCurrentSession()
  const live = useLive()
  const onSocket = isLive && currentId === id
  const features = (onSocket && live.features) || analysis.data?.features
  const sqi = (onSocket && live.signalQuality) || quality.data
  const rn = riskNow.data as RiskNow | null | undefined
  const riskScore = (onSocket ? live.risk?.riskScore : undefined) ?? rn?.riskScore ?? target?.latestRiskScore ?? null
  const level = riskLevelOf((onSocket && live.risk?.riskLevel) || rn?.riskLevel || target?.latestRiskLevel, riskScore)
  const fatigue = (onSocket ? live.ai?.fatigueProbability : undefined) ?? analysis.data?.fatigueProbability ?? target?.latestFatigueProbability ?? null
  const stage = (rn?.stage ?? (analysis.data as Win | null | undefined)?.stage ?? null) as FatigueStage | null
  const score = isNum(riskScore) ? Math.round(riskScore) : null
  const ready = settled(summary) && settled(recent) && (!id || settled(analysis))
  const shown = useCountUp(ready ? score : null)

  const wins = asList<Win>(windows.data)
  const tlRaw = riskTl.data
  const tl: RiskTimelinePoint[] = Array.isArray(tlRaw) ? tlRaw : tlRaw?.points ?? []
  const sum = asum.data as (AnalysisSummary & { averageRisk?: number; maxRisk?: number; lowConfidenceWindows?: number }) | null | undefined
  const evList = asList<RiskEvent>(events.data).sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  const ivList = asList<Intervention>(ivs.data)
  const c = cmp.data as Cmp | null | undefined
  const deviceList = asList<Device>(devices.data)
  const online = deviceList.filter((d) => d.status === 'ONLINE')

  const mdfL = wins.map((w) => w.features?.mdfLeft).filter(isNum)
  const mdfR = wins.map((w) => w.features?.mdfRight).filter(isNum)
  const rmsL = wins.map((w) => w.features?.rmsLeft).filter(isNum).map((v) => v * 1000)
  const rmsR = wins.map((w) => w.features?.rmsRight).filter(isNum).map((v) => v * 1000)
  const riskSeries = tl.map((p) => p.riskScore).filter(isNum)
  const stageCount = STAGES.map((st) => wins.filter((w) => w.stage === st.key).length)
  const stageTotal = stageCount.reduce((a, b) => a + b, 0)
  const latency = mean(wins.slice(-20).map((w) => w.latencyMs).filter(isNum))

  const dayStart = new Date(new Date(now).setHours(0, 0, 0, 0)).getTime()
  const todays = sessions.filter((x) => Date.parse(x.startTime || x.createdAt || '') >= dayStart)
  const todaySeconds = todays.reduce((a, x) => a + (x.durationSeconds ?? 0), 0)

  const todos: { text: string; href: string; alert?: boolean }[] = []
  if (devices.data !== undefined && deviceList.length === 0) todos.push({ text: '注册并绑定一台贴片设备', href: '/devices' })
  else if (devices.data !== undefined && online.length === 0) todos.push({ text: '设备全部离线，检查 Wi-Fi 和电量', href: '/devices', alert: true })
  if (baseline.data === null || (baseline.data && !(baseline.data as Baseline).baselineId)) todos.push({ text: '建立个人基线，让评分更准确', href: '/baseline' })
  if (s && !s.todaySessions) todos.push({ text: '完成今天的第一次监测', href: '/start' })

  // ---------------------------------------------------------------- entrance choreography
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || !ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('.ov-stage-bg', { scale: 1.08, opacity: 0, duration: 1.1 })
        .from('.ov-body', { opacity: 0, y: 40, duration: 0.9 }, 0.15)
        .from('.ov-gauge', { opacity: 0, scale: 0.94, transformOrigin: '50% 100%', duration: 0.9 }, 0.25)
        .from('.ov-patch', { opacity: 0, scale: 0.4, transformOrigin: 'center', transformBox: 'fill-box', duration: 0.6, ease: 'back.out(2)' }, 0.6)
        .add(() => {
          el.querySelectorAll<SVGPolylineElement>('.ov-line').forEach((l, i) => {
            const len = l.getTotalLength()
            gsap.fromTo(l, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.7, delay: i * 0.04, ease: 'power2.inOut', clearProps: 'strokeDasharray,strokeDashoffset' })
          })
        }, 0.75)
        .from('.ov-channel text', { opacity: 0, x: (i) => (i % 2 ? 0 : 0), duration: 0.4, stagger: 0.015 }, 0.95)
        .from('.ov-panel > *', { opacity: 0, y: 14, duration: 0.5, stagger: 0.05 }, 0.2)
        .from('.ov-kpi', { opacity: 0, y: 8, duration: 0.4, stagger: 0.04 }, 0.1)
        .add(() => {
          el.querySelectorAll<SVGPolylineElement>('.ov-spark').forEach((l) => {
            const len = l.getTotalLength() || 1
            gsap.fromTo(l, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.out', clearProps: 'strokeDasharray,strokeDashoffset' })
          })
        }, 0.5)
    }, el)
    return () => ctx.revert()
  }, [ready])

  // ---------------------------------------------------------------- stage parallax (texture and bubbles drift with the cursor)
  const stageRef = useRef<HTMLDivElement>(null)
  const onStageMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = stageRef.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = el.getBoundingClientRect()
    const dx = (e.clientX - r.left) / r.width - 0.5
    const dy = (e.clientY - r.top) / r.height - 0.5
    gsap.to(el.querySelectorAll('[data-depth]'), {
      x: (_i: number, t: Element) => dx * Number((t as HTMLElement).dataset.depth) * 40,
      y: (_i: number, t: Element) => dy * Number((t as HTMLElement).dataset.depth) * 40,
      duration: 1.2,
      ease: 'power3.out'
    })
  }

  const factors: RiskFactor[] = rn?.factors ?? []
  const elapsed = target?.durationSeconds ?? null
  const nowText = new Date(now).toLocaleTimeString('zh-CN', { hour12: false })

  // 7 days
  const days = Array.from({ length: 7 }, (_, i) => new Date(new Date(dayStart).setDate(new Date(dayStart).getDate() - 6 + i)))
  const week = days.map((d) => {
    const own = sessions.filter((x) => {
      const t = Date.parse(x.startTime || x.createdAt || '')
      return Number.isFinite(t) && dayKeyOf(new Date(t)) === dayKeyOf(d)
    })
    const risks = own.map((x) => x.latestRiskScore).filter(isNum)
    return { d, n: own.length, max: risks.length ? Math.max(...risks) : null }
  })
  const pos = (ms: number) => Math.max(0, Math.min(100, ((ms - dayStart) / 86400000) * 100))

  return (
    <div ref={rootRef} className="flex flex-col gap-3 xl:h-[calc(100vh-24px)] xl:min-h-[680px]">
      {summary.error && !s && <ErrorState message={summary.error.message} onRetry={summary.reload} />}

      {/* ============================================================ header */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 xl:pr-14">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] text-ink/45">
            <span className="tracking-[0.18em]">MYOGUARD · OVERVIEW</span>
            {target?.sourceType && <span className="rounded-full border border-[#E2DED4] px-2 py-px text-[10px] text-ink/55">{SOURCE_LABEL[target.sourceType] ?? target.sourceType}</span>}
          </p>
          <h1 className="mt-0.5 flex items-center gap-2 truncate text-[20px] font-medium text-ink">
            <span className={clsx('h-2 w-2 shrink-0 rounded-full', isLive ? 'animate-pulse-dot bg-teal' : 'bg-ink/25')} />
            {target ? (
              <>
                {isLive ? '正在监测' : '最近一次'} · {sessionName(target)}
                <span className="text-[13px] font-normal tabular-nums text-ink/40">
                  {shortId(target.sessionId)} · {timeOf(target.startTime || target.createdAt)}
                </span>
              </>
            ) : (
              '还没有监测'
            )}
          </h1>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-ink/55">
          <span className="flex items-center gap-3">
            {SERVICES.map(([k, label]) => {
              const st = (s?.services as Record<string, string> | undefined)?.[k]
              return (
                <span key={k} className="flex items-center gap-1" title={`${label} · ${st ?? '未知'}`}>
                  <span className={clsx('h-1.5 w-1.5 rounded-full', st === 'UP' ? 'bg-teal' : st ? 'bg-[#B8625C]' : 'bg-ink/20')} />
                  {label}
                </span>
              )
            })}
          </span>
          <span className="tabular-nums">
            设备 {online.length}/{deviceList.length} 在线
          </span>
          <span className="w-[64px] text-[13px] tabular-nums text-ink">{nowText}</span>
          <ButtonLink href={isLive && target ? sessionHref(target) : '/start'} size="sm">
            {isLive ? '进入实时视图' : '开始监测'}
          </ButtonLink>
          {target && !isLive && (
            <ButtonLink href={sessionHref(target)} variant="secondary" size="sm">
              查看报告
            </ButtonLink>
          )}
        </div>
      </header>

      {/* ============================================================ KPI rail */}
      <div className="grid grid-cols-2 gap-y-3 border-y border-[#EAE7DF] py-2.5 sm:grid-cols-4 xl:grid-cols-8">
        <Kpi label="已持续" value={isNum(elapsed) ? clock(elapsed) : '—'} />
        <Kpi label="高风险时长" value={isNum(sum?.highRiskDurationSeconds) ? clock(sum?.highRiskDurationSeconds) : '—'} tone={sum?.highRiskDurationSeconds ? 'risk' : undefined} />
        <Kpi label="疲劳起始" value={isNum(sum?.fatigueStartSecond) ? clock(sum?.fatigueStartSecond) : '—'} />
        <Kpi label="平均 / 最高风险" value={isNum(sum?.averageRisk) ? `${Math.round(sum!.averageRisk!)} / ${Math.round(sum?.maxRisk ?? 0)}` : '—'} />
        <Kpi label="平均疲劳概率" value={isNum(sum?.averageFatigueProbability) ? pct(sum?.averageFatigueProbability, 0) : '—'} />
        <Kpi label="分析窗口" value={isNum(sum?.windowCount) ? sum!.windowCount! : '—'} unit="个" />
        <Kpi label="今日提醒" value={s ? s.todayHighRiskEvents ?? 0 : '—'} unit="次" tone={s?.todayHighRiskEvents ? 'risk' : undefined} />
        <Kpi label="今日监测" value={s ? `${s.todaySessions ?? 0} 次` : '—'} unit={todaySeconds ? clock(todaySeconds) : undefined} />
      </div>

      {/* ============================================================ main */}
      <div className="grid min-h-0 flex-1 gap-5 xl:grid-cols-[264px_minmax(0,1fr)_264px]">
        {/* ---------------- left */}
        <aside className="ov-panel flex min-h-0 flex-col gap-4 overflow-hidden">
          <section>
            <Eyebrow n="01" title="疲劳风险评分" meta={isNum(rn?.elapsedSecond) ? `@ ${clock(rn?.elapsedSecond)}` : undefined} />
            <div className="flex items-end gap-3">
              <span className={clsx('text-[84px] font-light leading-[0.8] tabular-nums tracking-[-0.04em]', level === 'HIGH' ? 'text-[#9E4A44]' : 'text-[#2F7F78]')}>
                {shown ?? '—'}
              </span>
              <span className="pb-1 text-[12px] leading-tight text-ink/55">
                <span className="block text-ink/35">/ 100</span>
                <span className="mt-1 flex items-center gap-1.5 text-[13px] text-ink">
                  <span className={clsx('h-1.5 w-1.5 rounded-full', level ? RISK_DOT[level] : 'bg-ink/25')} />
                  {level ? LEVEL_TEXT[level] : '无评分'}
                </span>
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 border-y border-[#EAE7DF] text-[11px]">
              {[
                ['疲劳概率', pct(fatigue, 0)],
                ['阶段', STAGES.find((x) => x.key === stage)?.text ?? '—'],
                ['左右对称', num(features?.symmetryIndex, 2)]
              ].map(([k, v]) => (
                <div key={k} className="border-l border-[#EAE7DF] py-1.5 pl-2 first:border-l-0 first:pl-0">
                  <p className="text-ink/45">{k}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-ink">{v}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <Eyebrow n="1.1" title="因子分解" meta="归一化 × 权重" />
            <ul className="space-y-2">
              {(factors.length ? factors : []).map((f) => (
                <li key={f.name} className="text-[11px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-ink/65">{RISK_FACTOR_TEXT[f.name] ?? f.name}</span>
                    <span className="shrink-0 tabular-nums text-ink/45">
                      {num((f.normalized ?? 0) * 100, 0)} <span className="text-ink/30">× {num(f.weight, 2)}</span>
                    </span>
                  </div>
                  <div className="mt-1">
                    <Meter value={(f.normalized ?? 0) * 100} color={(f.normalized ?? 0) >= 0.6 ? 'bg-[#B8625C]' : 'bg-teal'} />
                  </div>
                </li>
              ))}
              {!factors.length && <li className="text-[11px] text-ink/35">还没有风险因子</li>}
            </ul>
          </section>

          {!!rn?.reasons?.length && (
            <section className="[@media(min-width:1280px)_and_(max-height:860px)]:hidden">
              <Eyebrow n="1.2" title="判断依据" />
              <ul className="space-y-1 text-[11px] leading-snug text-ink/65">
                {rn.reasons.slice(0, 3).map((r) => (
                  <li key={r} className="flex gap-2">
                    <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-teal" />
                    {r}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <Eyebrow n="1.3" title="疲劳阶段分布" meta={stageTotal ? `${stageTotal} 个窗口` : undefined} />
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#ECE9E1]">
              {STAGES.map((st, i) => (stageCount[i] ? <span key={st.key} className="h-full transition-[width] duration-700" style={{ width: `${(stageCount[i] / stageTotal) * 100}%`, background: st.color }} /> : null))}
            </div>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              {STAGES.map((st, i) => (
                <li key={st.key} className={clsx('flex items-center gap-1.5', stage === st.key ? 'text-ink' : 'text-ink/50')}>
                  <span className={clsx('h-1.5 w-1.5 rounded-full', stage === st.key && 'ring-2 ring-offset-1')} style={{ background: st.color, ['--tw-ring-color' as string]: st.color }} />
                  <span className="flex-1">{st.text}</span>
                  <span className="tabular-nums text-ink/40">{stageTotal ? `${Math.round((stageCount[i] / stageTotal) * 100)}%` : '—'}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-auto border-t border-[#EAE7DF] pt-2 text-[11px] text-ink/50">
            <div className="flex justify-between">
              <span>模型</span>
              <span className="tabular-nums text-ink/70">{(analysis.data?.modelVersion ?? s?.productionModel) || '—'}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>置信度 · 推理延迟</span>
              <span className="tabular-nums text-ink/70">
                {pct(analysis.data?.confidence, 0)} · {latency !== null ? `${Math.round(latency)} ms` : '—'}
              </span>
            </div>
          </section>
        </aside>

        {/* ---------------- centre stage */}
        <div
          ref={stageRef}
          onMouseMove={onStageMove}
          className="relative order-first min-h-[560px] overflow-hidden rounded-[20px] xl:order-none xl:min-h-0"
        >
          <div className="ov-stage-bg absolute inset-0 animate-gradient bg-[length:160%_160%] bg-[linear-gradient(150deg,#C3E59A_0%,#8FD3B4_30%,#50B9AF_62%,#3E9E96_100%)]" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-depth="0.4" src="/site/bg/triangles.png" alt="" aria-hidden className="pointer-events-none absolute -inset-8 h-[calc(100%+4rem)] w-[calc(100%+4rem)] object-cover opacity-60" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-depth="1" src="/site/bg/bolha1.png" alt="" aria-hidden className="pointer-events-none absolute -left-24 -top-20 w-[360px] animate-breathing opacity-50 blur-sm" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-depth="-0.7" src="/site/bg/bolha1.png" alt="" aria-hidden className="pointer-events-none absolute -bottom-24 -right-16 w-[300px] animate-breathing opacity-40 blur-sm" />

          {/* corner marks */}
          {['left-3 top-3 border-l border-t', 'right-3 top-3 border-r border-t', 'left-3 bottom-3 border-l border-b', 'right-3 bottom-3 border-r border-b'].map((p) => (
            <span key={p} aria-hidden className={clsx('pointer-events-none absolute h-4 w-4 border-white/70', p)} />
          ))}
          <p className="pointer-events-none absolute left-6 top-5 text-[10px] tracking-[0.2em] text-white/75">FIG. 01 · 背面 · POSTERIOR VIEW</p>
          <p className="pointer-events-none absolute right-6 top-5 hidden text-right min-[1400px]:block text-[10px] tracking-[0.2em] text-white/75 tabular-nums">
            sEMG {target?.samplingRate ?? '—'} Hz · {target?.channels?.length ?? 12} CH
          </p>

          <div className="absolute inset-x-2 bottom-8 top-10">
            <OverviewFigure score={shown} fatigue={isNum(fatigue) ? fatigue : null} level={level} live={isLive} quality={sqi} channelFeatures={onSocket ? live.channelFeatures : null} />
          </div>

          <div className={clsx('site pointer-events-none absolute bottom-5 left-6 w-[120px] bg-transparent', !isLive && 'pp-idle')}>
            <ParticlePatch className="h-auto w-full" />
            <p className="font-hmos mt-0.5 text-[10px] tracking-[0.12em] text-white/75">柔性贴片 · 2 × 6</p>
          </div>
          <p className="pointer-events-none absolute bottom-5 right-6 text-right text-[10px] leading-relaxed tracking-[0.1em] text-white/75 tabular-nums">
            {isLive ? '● LIVE' : '○ IDLE'} · {isNum(elapsed) ? clock(elapsed) : '—'}
            <br />
            SQI {num(sqi?.sqi, 0)} · {sqi?.goodChannels ?? '—'}/{sqi?.totalChannels ?? 12} 良好
          </p>
        </div>

        {/* ---------------- right */}
        <aside className="ov-panel flex min-h-0 flex-col gap-4 overflow-hidden">
          <section>
            <Eyebrow n="02" title="风险演变" meta={riskSeries.length ? `${riskSeries.length} 点 · 峰值 ${Math.round(Math.max(...riskSeries))}` : undefined} />
            <Spark series={[thin(riskSeries, 140)]} colors={[level === 'HIGH' ? '#B8625C' : '#50B9AF']} height={58} bands={[30, 60]} range={[0, 100]} />
            <div className="mt-1 flex justify-between text-[10px] tabular-nums text-ink/35">
              <span>开始</span>
              <span>30 · 60 阈值</span>
              <span>现在</span>
            </div>
          </section>

          <section>
            <Eyebrow n="03" title="中值频率 MDF" meta={changeOf(mdfL) !== null ? `较开始 ${num(changeOf([...mdfL].map((v, i) => (v + (mdfR[i] ?? v)) / 2)), 1)}%` : undefined} />
            <Spark series={[thin(mdfL, 140), thin(mdfR, 140)]} colors={['#50B9AF', '#2F7F78']} height={44} />
            <div className="mt-1 flex gap-4 text-[11px] tabular-nums text-ink/55">
              <span className="flex items-center gap-1.5"><span className="h-px w-3 bg-teal" />左 {num(features?.mdfLeft, 1)} Hz</span>
              <span className="flex items-center gap-1.5"><span className="h-px w-3 bg-[#2F7F78]" />右 {num(features?.mdfRight, 1)} Hz</span>
            </div>
          </section>

          <section>
            <Eyebrow n="04" title="均方根幅值 RMS" meta={changeOf(rmsL) !== null ? `较开始 ${num(changeOf(rmsL), 1)}%` : undefined} />
            <Spark series={[thin(rmsL, 140), thin(rmsR, 140)]} colors={['#50B9AF', '#2F7F78']} height={44} />
            <div className="mt-1 flex gap-4 text-[11px] tabular-nums text-ink/55">
              <span className="flex items-center gap-1.5"><span className="h-px w-3 bg-teal" />左 {num(isNum(features?.rmsLeft) ? features!.rmsLeft! * 1000 : null)} µV</span>
              <span className="flex items-center gap-1.5"><span className="h-px w-3 bg-[#2F7F78]" />右 {num(isNum(features?.rmsRight) ? features!.rmsRight! * 1000 : null)} µV</span>
            </div>
          </section>

          <section>
            <Eyebrow n="05" title="电极信号质量" meta={sqi?.level ? `${sqi.level} · 工频 ${num(sqi.powerlineNoise, 2)}` : undefined} />
            <div className="grid grid-cols-6 gap-1">
              {(['CH1', 'CH2', 'CH3', 'CH7', 'CH8', 'CH9', 'CH4', 'CH5', 'CH6', 'CH10', 'CH11', 'CH12'] as const).map((ch) => {
                const v = sqi?.perChannel?.[ch]?.sqi
                return (
                  <div key={ch} title={`${ch} · SQI ${num(v, 1)}`} className={clsx('rounded-[4px] px-1 py-1 text-center transition-colors', !isNum(v) ? 'bg-[#ECE9E1] text-ink/35' : v >= 70 ? 'bg-[#E3F1EE] text-[#2F7F78]' : v >= 40 ? 'bg-[#F1EFE8] text-ink/60' : 'bg-[#F4E3E1] text-[#9E4A44]')}>
                    <p className="text-[9px] leading-none opacity-70">{ch}</p>
                    <p className="mt-0.5 text-[12px] leading-none tabular-nums">{isNum(v) ? Math.round(v) : '—'}</p>
                  </div>
                )
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-ink/45 [@media(min-width:1280px)_and_(max-height:820px)]:hidden">
              <span>基线漂移 {num(sqi?.baselineDrift, 2)}</span>
              <span className={clsx(sqi?.motionArtifact && 'text-[#9E4A44]')}>运动伪迹 {sqi?.motionArtifact ? '有' : '无'}</span>
              <span className={clsx(sqi?.saturation && 'text-[#9E4A44]')}>饱和 {sqi?.saturation ? '有' : '无'}</span>
            </div>
          </section>

          <section className="mt-auto border-t border-[#EAE7DF] pt-2 text-[11px] text-ink/50">
            <div className="flex justify-between">
              <span>个体基线</span>
              {c?.hasBaseline ? (
                <span className="tabular-nums text-ink/70">
                  MDF {num(c.mdfChangePercent, 1)}% · RMS {num(c.rmsChangePercent, 1)}%
                </span>
              ) : (
                <Link href="/baseline" className="text-teal transition-colors hover:text-[#2F7F78]">
                  未建立 · 去建立 →
                </Link>
              )}
            </div>
            {deviceList.slice(0, 1).map((d) => (
              <div key={d.deviceId} className="mt-1 flex justify-between">
                <span className="truncate">{d.name ?? d.deviceCode}</span>
                <span className="shrink-0 tabular-nums text-ink/70">
                  {d.status === 'ONLINE' ? '在线' : '离线'} · {d.firmwareVersion ?? '—'} · {isNum(d.battery) ? `${d.battery}%` : '电量 —'}
                </span>
              </div>
            ))}
          </section>
        </aside>
      </div>

      {/* ============================================================ bottom strip */}
      <div className="ov-panel grid gap-6 border-t border-[#EAE7DF] pt-3 md:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1.4fr_1.2fr]">
        <section>
          <Eyebrow n="07" title="近 7 天" meta="当天最高风险" />
          <div className="flex h-[52px] items-end gap-1.5">
            {week.map(({ d, n, max }, i) => {
              const lv = riskLevelOf(null, max)
              return (
                <div key={dayKeyOf(d)} className="group flex h-full flex-1 flex-col items-center justify-end" title={`${d.getMonth() + 1}/${d.getDate()} · ${n} 次${max !== null ? ` · 最高 ${Math.round(max)}` : ''}`}>
                  <span className={clsx('w-full rounded-t-[2px] transition-[height,opacity] duration-700 group-hover:opacity-75', max !== null ? (lv ? RISK_DOT[lv] : 'bg-ink/25') : 'bg-[#EFECE4]')} style={{ height: max !== null ? Math.max(4, (max / 100) * 40) : 4 }} />
                  <span className={clsx('mt-1 text-[9px] tabular-nums', i === 6 ? 'text-ink' : 'text-ink/35')}>{i === 6 ? '今' : d.getDate()}</span>
                </div>
              )
            })}
          </div>
        </section>

        <section>
          <Eyebrow n="08" title="今日 24 小时" meta={`${todays.length} 次 · ${clock(todaySeconds)}`} />
          <div className="relative mt-4 h-5">
            <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-[#E4E0D6]" />
            {[0, 6, 12, 18, 24].map((h) => (
              <span key={h} aria-hidden className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-ink/20" style={{ left: `${(h / 24) * 100}%` }} />
            ))}
            {todays.map((x) => {
              const st = Date.parse(x.startTime || x.createdAt || '')
              const end = x.status === 'RUNNING' ? now : st + (x.durationSeconds ?? 0) * 1000
              const lv = riskLevelOf(null, x.latestRiskScore)
              return (
                <Link key={x.sessionId} href={sessionHref(x)} title={`${sessionName(x)} · ${timeOf(st)}`} className={clsx('absolute top-1/2 h-2.5 min-w-[5px] -translate-y-1/2 rounded-full transition-opacity hover:opacity-70', lv ? RISK_DOT[lv] : 'bg-ink/25', x.status === 'RUNNING' && 'animate-pulse-dot')} style={{ left: `${pos(st)}%`, width: `${Math.max(pos(end) - pos(st), 0.4)}%` }} />
              )
            })}
            <span aria-hidden className="absolute -top-1 bottom-[-4px] w-px bg-ink/60" style={{ left: `${pos(now)}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[9px] tabular-nums text-ink/35">
            {['0', '6', '12', '18', '24'].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </section>

        <section className="min-w-0">
          <Eyebrow n="09" title="风险提醒" meta={evList.length ? `${evList.length} 次` : undefined} />
          <ul className="text-[11px]">
            {evList.slice(0, 3).map((e) => (
              <li key={e.riskEventId} className="flex items-baseline gap-2 border-b border-[#EAE7DF] py-1 last:border-b-0">
                <span className={clsx('h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full', (e.riskLevel ?? e.level) === 'HIGH' ? 'bg-[#B8625C]' : 'bg-teal')} />
                <span className="w-[52px] shrink-0 tabular-nums text-ink/40">{isNum(e.elapsedSecond) ? clock(e.elapsedSecond) : timeOf(e.timestamp)}</span>
                <span className="min-w-0 flex-1 truncate text-ink/70">{e.title ?? e.message ?? e.code}</span>
                <span className="shrink-0 tabular-nums text-ink/50">{isNum(e.riskScore) ? Math.round(e.riskScore) : ''}</span>
              </li>
            ))}
            {!evList.length && <li className="py-1 text-ink/35">还没有提醒</li>}
          </ul>
        </section>

        <section className="min-w-0">
          <Eyebrow n="10" title="干预与待办" meta={ivList.length ? `完成 ${ivList.filter((x) => x.status === 'COMPLETED').length}/${ivList.length}` : undefined} />
          <ul className="text-[11px]">
            {[
              ...todos.map((t) => ({ key: t.text, text: t.text, href: t.href, dot: t.alert ? 'bg-[#B8625C]' : 'bg-ink/30' })),
              ...ivList.slice(0, Math.max(0, 3 - todos.length)).map((x) => ({
                key: x.interventionId,
                text: `${x.title} · ${x.status === 'COMPLETED' ? '已完成' : x.status === 'SUGGESTED' ? '建议' : '进行中'}`,
                href: target ? `${sessionHref(target)}` : '/history',
                dot: x.status === 'COMPLETED' ? 'bg-teal' : 'bg-[#A6DB50]'
              }))
            ].map((t) => (
              <li key={t.key} className="border-b border-[#EAE7DF] last:border-b-0">
                <Link href={t.href} className="group flex items-center gap-2 py-1 text-ink/70 transition-colors hover:text-ink">
                  <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', t.dot)} />
                  <span className="min-w-0 flex-1 truncate">{t.text}</span>
                  <span className="text-ink/25 transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-teal">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="-mt-1 text-[10px] text-ink/35">{DISCLAIMER}</p>
    </div>
  )
}
