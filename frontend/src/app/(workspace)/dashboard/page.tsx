'use client'
// =============================================================================
// Overview (/dashboard) — one full-viewport instrument panel, no scrolling from 1280px.
//   header : session, data source, service health, clock, primary action
//   stage  : dark hologram stage — the hero risk score, the body (OverviewFigure) with gauge and 12 channel
//            read-outs, and the live 12-channel sEMG ribbon along the bottom
//   right  : risk evolution · risk factors · fatigue stages · MDF / RMS · alerts
//   bottom : two session numbers · fatigue-stage chapters drawn as postures · the moves of the latest suggested intervention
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
import type { WaveSeries } from '@/hooks/useSessionSocket'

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
  const from = useRef(0)
  useEffect(() => {
    if (target === null) return setShown(null)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(target)
    const o = { v: from.current }
    const tw = gsap.to(o, {
      v: target,
      duration: from.current ? 0.6 : 1.4,
      ease: 'power3.out',
      onUpdate: () => {
        from.current = o.v
        setShown(Math.round(o.v))
      }
    })
    return () => {
      tw.kill()
    }
  }, [target])
  return shown
}

// ------------------------------------------------------------------ primitives
function Eyebrow({ title, meta }: { title: string; meta?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <p className="text-[11px] tracking-[0.12em] text-ink/55">{title}</p>
      {meta && <p className="truncate text-[11px] tabular-nums text-ink/40">{meta}</p>}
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
      <p className={clsx('mt-1 truncate text-[19px] font-medium leading-none tabular-nums tracking-tight', tone === 'risk' ? 'text-[#9E4A44]' : 'text-ink')}>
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


/** the live 12-channel sEMG overlaid as one ribbon (last 3 s); CH1–CH6 mint, CH7–CH12 lime */
function SignalRibbon({ getWaveform }: { getWaveform: () => WaveSeries }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const getRef = useRef(getWaveform)
  getRef.current = getWaveform
  useEffect(() => {
    const cv = ref.current
    const g = cv?.getContext('2d')
    if (!cv || !g) return
    let raf = 0
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const w = cv.clientWidth
      const h = cv.clientHeight
      if (cv.width !== Math.round(w * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const { rate, channels } = getRef.current()
      const keys = Object.keys(channels)
      const n = Math.max(2, Math.round(rate * 3))
      let peak = 1e-9
      const cut = keys.map((k) => channels[k].slice(-n))
      cut.forEach((pts) => pts.forEach(([, v]) => (peak = Math.max(peak, Math.abs(v)))))
      cut.forEach((pts, ci) => {
        if (pts.length < 2) return
        g.strokeStyle = /^CH([7-9]|1[0-2])$/.test(keys[ci]) ? 'rgba(47,127,120,0.18)' : 'rgba(47,127,120,0.26)'
        g.lineWidth = 1
        g.beginPath()
        const x0 = (n - pts.length) / (n - 1)
        pts.forEach(([, v], i) => {
          const x = (x0 + i / (n - 1)) * w
          const y = h / 2 - (v / peak) * h * 0.46
          if (i) g.lineTo(x, y)
          else g.moveTo(x, y)
        })
        g.stroke()
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} aria-hidden className="h-full w-full [mask-image:linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)]" />
}

type Pose = 'upright' | 'slouch' | 'slump' | 'stand'
const POSE_OF: Record<FatigueStage, Pose> = {
  NORMAL: 'upright',
  STABLE: 'upright',
  MILD_FATIGUE: 'slouch',
  FATIGUE_ACCUMULATION: 'slump',
  HIGH_RISK: 'slump',
  RECOVERY: 'stand'
}
const MOVES: { key: string; text: string; words: string[] }[] = [
  { key: 'extension', text: '后仰', words: ['后仰', '伸展'] },
  { key: 'sidebend', text: '侧屈', words: ['侧屈', '侧弯'] },
  { key: 'walk', text: '踏步', words: ['踏步', '走动', '步行'] }
]
const MAX_CHAPTERS = 8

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
  const windows = useApi(
    () =>
      id
        ? api.sessions.analysis(id, { page: 1, pageSize: 1 }).then((head) => {
            const pages = Math.max(1, Math.ceil((head?.total ?? 0) / 500))
            return Promise.all([pages - 1, pages].filter((n) => n >= 1).map((n) => api.sessions.analysis(id, { page: n, pageSize: 500 }))).then((parts) =>
              parts.flatMap((x) => asList<Win>(x))
            )
          })
        : null,
    [id],
    slow
  )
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
  const latency = mean(wins.slice(-20).map((w) => w.latencyMs).filter(isNum))

  const chapters: { stage: FatigueStage; from: number; to: number }[] = []
  for (const p of tl as (RiskTimelinePoint & { stage?: FatigueStage })[]) {
    if (!p.stage || !isNum(p.elapsedSecond)) continue
    const last = chapters[chapters.length - 1]
    if (last && last.stage === p.stage) last.to = p.elapsedSecond
    else chapters.push({ stage: p.stage, from: p.elapsedSecond, to: p.elapsedSecond })
  }
  const shownChapters = chapters.slice(-MAX_CHAPTERS)
  type Iv = Intervention & { createdElapsedSecond?: number }
  const latestIv = [...(ivList as Iv[])].sort((a, b) => (b.createdElapsedSecond ?? 0) - (a.createdElapsedSecond ?? 0))[0]
  const moves = latestIv ? MOVES.filter((m) => m.words.some((w) => latestIv.content?.includes(w))) : []
  const ivDone = ivList.filter((x) => x.status === 'COMPLETED').length
  const alertGroups = (() => {
    const m = new Map<string, RiskEvent[]>()
    for (const e of evList) {
      const k = e.title ?? e.message ?? e.code ?? '风险提醒'
      m.set(k, [...(m.get(k) ?? []), e])
    }
    return [...m.entries()].map(([title, list]) => {
      const ts = list.map((e) => e.elapsedSecond).filter(isNum).sort((a, b) => a - b)
      const gaps = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
      return { title, list, latest: list[0], every: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null }
    })
  })()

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
        .from('.ov-hero > *', { opacity: 0, y: 24, duration: 0.8, stagger: 0.08 }, 0.35)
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
  const sitF = factors.find((f) => f.name === 'SITTING_DURATION')
  const sitLoad = isNum(sitF?.normalized) ? Math.max(0, Math.min(1, sitF!.normalized!)) : null
  const openIv = ivList.find((x) => x.status !== 'COMPLETED')
  const lastEv = evList[0]
  const sinceAlert = isNum(elapsed) && isNum(lastEv?.elapsedSecond) ? Math.max(0, Math.round((elapsed - lastEv!.elapsedSecond!) / 60)) : null
  const nowText = new Date(now).toLocaleTimeString('zh-CN', { hour12: false })

  const servicesUp = SERVICES.filter(([k]) => (s?.services as Record<string, string> | undefined)?.[k] === 'UP').length
  const stageText = STAGES.find((x) => x.key === stage)?.text ?? '—'

  return (
    <div ref={rootRef} className="flex flex-col gap-3 xl:h-[calc(100vh-24px)] xl:min-h-[660px]">
      {summary.error && !s && <ErrorState message={summary.error.message} onRetry={summary.reload} />}

      {/* ============================================================ header */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 xl:pr-14">
        <h1 className="flex min-w-0 items-center gap-2.5 truncate text-[19px] font-medium text-ink">
          <span className={clsx('h-2 w-2 shrink-0 rounded-full', isLive ? 'animate-pulse-dot bg-teal' : 'bg-ink/25')} />
          {target ? `${isLive ? '正在监测' : '最近一次'} · ${sessionName(target)}` : '还没有监测'}
          {target?.sourceType && <span className="rounded-full border border-[#E2DED4] px-2 py-px text-[10px] font-normal text-ink/50">{SOURCE_LABEL[target.sourceType] ?? target.sourceType}</span>}
          {isNum(target?.timeScale) && target!.timeScale! > 1 && <span className="rounded-full border border-[#E2DED4] px-2 py-px text-[10px] font-normal tabular-nums text-ink/50">时间加速 ×{target!.timeScale}</span>}
        </h1>
        <div className="ml-auto flex items-center gap-5 text-[12px] text-ink/50">
          <span className="flex items-center gap-1.5" title={SERVICES.map(([k, l]) => `${l} ${(s?.services as Record<string, string> | undefined)?.[k] ?? '—'}`).join(' · ')}>
            <span className={clsx('h-1.5 w-1.5 rounded-full', s ? (servicesUp === SERVICES.length ? 'bg-teal' : 'bg-[#B8625C]') : 'bg-ink/20')} />
            服务 {s ? `${servicesUp}/${SERVICES.length}` : '—'}
          </span>
          <span className="tabular-nums">设备 {online.length}/{deviceList.length}</span>
          <span className="w-[62px] tabular-nums text-ink/80">{nowText}</span>
          <ButtonLink href={isLive && target ? sessionHref(target) : target ? sessionHref(target) : '/start'} size="sm">
            {isLive ? '进入实时视图' : target ? '查看报告' : '开始监测'}
          </ButtonLink>
        </div>
      </header>

      {/* ============================================================ main */}
      <div className="grid min-h-0 flex-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* ---------------- stage */}
        <div ref={stageRef} onMouseMove={onStageMove} className="ov-stage relative min-h-[600px] overflow-hidden xl:min-h-0">
          {/* atlas plate: no card, the figure stands on the paper with a soft mint halo and floor */}
          <div aria-hidden className="ov-stage-bg pointer-events-none absolute left-1/2 top-[30%] aspect-square w-[52%] max-w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(148,212,198,0.38),rgba(207,235,229,0.18)_60%,transparent)]" />
          <div aria-hidden className="pointer-events-none absolute bottom-[3%] left-1/2 h-[7%] w-[34%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(47,127,120,0.16),transparent)]" />

          {isLive && onSocket && (
            <div className="pointer-events-none absolute inset-x-[12%] bottom-12 h-[12%] opacity-35 [mask-image:linear-gradient(90deg,transparent,#000_30%,#000_70%,transparent)]">
              <SignalRibbon getWaveform={live.getWaveform} />
            </div>
          )}

          <div className="absolute bottom-4 left-[10%] right-4 top-6 2xl:left-4">
            <OverviewFigure score={shown} fatigue={isNum(fatigue) ? fatigue : null} level={level} live={isLive} quality={sqi} channelFeatures={onSocket ? live.channelFeatures : null} />
          </div>

          {/* hero number */}
          <div className="ov-hero pointer-events-none absolute left-8 top-7 text-ink">
            <p className="text-[11px] tracking-[0.24em] text-ink/45">疲劳风险</p>
            <p className={clsx('mt-1 text-[80px] font-extralight leading-[0.86] tracking-[-0.05em] tabular-nums 2xl:text-[136px]', level === 'HIGH' ? 'text-[#B8625C]' : 'text-ink')}>{shown ?? '—'}</p>
            <p className="mt-3 flex items-center gap-2 text-[13px] text-ink/60">
              <span className={clsx('rounded-full px-2.5 py-0.5 text-[11px]', level === 'HIGH' ? 'bg-[#B8625C] text-white' : 'bg-ink/[0.06] text-ink/70')}>{level ? LEVEL_TEXT[level] : '无评分'}</span>
              {stageText !== '—' && stageText !== (level ? LEVEL_TEXT[level] : '') && <span className="text-ink/45">{stageText}</span>}
            </p>
            <div className="mt-5 flex gap-6 text-[11px] text-ink/45">
              <span>
                <span className="mr-1.5 inline-block h-[2px] w-3 -translate-y-[3px] bg-[#A6DB50]" />
                疲劳概率 <span className="tabular-nums text-ink">{pct(fatigue, 0)}</span>
              </span>
            </div>
          </div>

          {/* seated plate: lumbar tint follows the sitting-duration risk factor */}
          <div className="ov-hero pointer-events-none absolute left-8 top-[max(33%,200px)] hidden xl:block">
            <p className="text-[11px] tracking-[0.24em] text-ink/45">连续久坐</p>
            <p className="mt-1 text-[30px] font-extralight leading-none tabular-nums tracking-tight text-ink">
              {isNum(elapsed) ? (
                <>
                  {elapsed >= 3600 && (
                    <>
                      {Math.floor(elapsed / 3600)}
                      <span className="ml-1 mr-2 text-[13px] text-ink/45">小时</span>
                    </>
                  )}
                  {Math.floor((elapsed % 3600) / 60)}
                  <span className="ml-1 text-[13px] text-ink/45">分</span>
                </>
              ) : (
                '—'
              )}
            </p>
            <div className="relative mt-3 aspect-[887/1671] h-[min(27vh,300px)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/myoguard/seated-calm.webp" alt="" className="absolute inset-0 h-full w-full" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/myoguard/seated.webp" alt="" className="absolute inset-0 h-full w-full transition-opacity duration-700" style={{ opacity: sitLoad ?? 0 }} />
            </div>
            <p className="-mt-6 text-[11px] text-ink/45">
              久坐负荷 <span className={clsx('tabular-nums', (sitLoad ?? 0) >= 0.6 ? 'text-[#B8625C]' : 'text-ink/80')}>{sitLoad !== null ? Math.round(sitLoad * 100) : '—'}</span>
            </p>
          </div>

          {/* stretch plate: comes forward when a break is due */}
          <div className="ov-hero pointer-events-none absolute right-8 top-[36%] hidden w-[96px] text-right xl:block min-[1400px]:w-[118px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/myoguard/stretch.webp" alt="" className="ml-auto w-full transition-opacity duration-700" style={{ opacity: openIv || level === 'HIGH' ? 1 : 0.35 }} />
            <p className="mt-2 text-[11px] tracking-[0.24em] text-ink/45">休息建议</p>
            <p className={clsx('mt-1 text-[13px] leading-snug', openIv || level === 'HIGH' ? 'text-[#B8625C]' : 'text-ink/60')}>
              {openIv?.title ?? (level === 'HIGH' ? '建议起身活动' : '暂无')}
            </p>
            {sinceAlert !== null && <p className="mt-1 text-[11px] tabular-nums text-ink/45">距上次提醒 {sinceAlert} 分钟</p>}
          </div>

          <div className="pointer-events-none absolute right-8 top-7 text-right">
            <p className="flex items-center justify-end gap-2 text-[11px] tracking-[0.24em] text-ink/45">
              {isLive && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-[#A6DB50]" />}
              {isLive ? 'LIVE' : 'IDLE'}
            </p>
            <p className="mt-1 text-[26px] font-extralight tabular-nums tracking-tight text-ink">{isNum(elapsed) ? clock(elapsed) : '—'}</p>
          </div>

          <p className="pointer-events-none absolute bottom-5 left-8 text-[11px] tracking-[0.16em] text-ink/45">
            L4–L5 · 12 CH · {target?.samplingRate ?? '—'} Hz
          </p>
          <p className="pointer-events-none absolute bottom-5 right-8 text-[11px] tabular-nums tracking-[0.16em] text-ink/45">
            SQI <span className="text-ink">{num(sqi?.sqi, 0)}</span>
          </p>
        </div>

        {/* ---------------- right */}
        <aside className="ov-panel relative isolate flex min-h-0 flex-col gap-5 overflow-hidden rounded-[20px] p-4">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[url('/myoguard/muscle-fiber.webp')] bg-[length:560px] opacity-[0.22] [mask-image:linear-gradient(180deg,#000,rgba(0,0,0,0.35))]"
          />
          <section>
            <Eyebrow title="风险演变" meta={riskSeries.length ? `峰值 ${Math.round(Math.max(...riskSeries))}` : undefined} />
            <Spark series={[thin(riskSeries, 140)]} colors={[level === 'HIGH' ? '#B8625C' : '#50B9AF']} height={64} bands={[30, 60]} range={[0, 100]} />
          </section>

          <section>
            <Eyebrow title="风险因子" />
            <ul className="space-y-2.5">
              {factors.map((f) => (
                <li key={f.name} className="text-[12px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-ink/65">{RISK_FACTOR_TEXT[f.name] ?? f.name}</span>
                    {f.name === 'BASELINE_DEVIATION' && !f.weight ? <span className="shrink-0 text-ink/40">未建立基线</span> : <span className="shrink-0 tabular-nums text-ink/80">{num((f.normalized ?? 0) * 100, 0)}</span>}
                  </div>
                  <div className="mt-1.5">
                    <Meter value={(f.normalized ?? 0) * 100} color={(f.normalized ?? 0) >= 0.6 ? 'bg-[#B8625C]' : 'bg-teal'} />
                  </div>
                </li>
              ))}
              {!factors.length && <li className="text-[12px] text-ink/35">还没有风险因子</li>}
            </ul>
          </section>

          <section>
            <Eyebrow title="肌电趋势" meta={changeOf(mdfL) !== null ? `MDF ${num(changeOf(mdfL), 0)}%` : undefined} />
            <Spark series={[thin(mdfL, 140), thin(mdfR, 140)]} colors={['#50B9AF', '#2F7F78']} height={36} />
            <div className="mb-2.5 mt-1 flex justify-between text-[11px] tabular-nums text-ink/50">
              <span>MDF</span>
              <span>
                左 <span className="text-ink/80">{num(features?.mdfLeft, 0)}</span> · 右 <span className="text-ink/80">{num(features?.mdfRight, 0)}</span> Hz
              </span>
            </div>
            <Spark series={[thin(rmsL, 140), thin(rmsR, 140)]} colors={['#50B9AF', '#2F7F78']} height={36} />
            <div className="mt-1 flex justify-between text-[11px] tabular-nums text-ink/50">
              <span>RMS</span>
              <span>
                左 <span className="text-ink/80">{num(isNum(features?.rmsLeft) ? features!.rmsLeft! * 1000 : null)}</span> · 右{' '}
                <span className="text-ink/80">{num(isNum(features?.rmsRight) ? features!.rmsRight! * 1000 : null)}</span> µV
              </span>
            </div>
          </section>

          <section className="min-w-0">
            <Eyebrow title="风险提醒" meta={evList.length ? `共 ${evList.length} 次` : undefined} />
            <ul className="text-[12px]">
              {alertGroups.slice(0, 3).map((g) => (
                <li key={g.title} className="border-b border-[#EAE7DF] py-1.5 last:border-b-0">
                  <div className="flex items-baseline gap-2.5">
                    <span className={clsx('h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full', (g.latest.riskLevel ?? g.latest.level) === 'HIGH' ? 'bg-[#B8625C]' : 'bg-teal')} />
                    <span className="min-w-0 flex-1 truncate text-ink/70">{g.title}</span>
                    <span className="shrink-0 tabular-nums text-ink/40">{g.list.length} 次</span>
                  </div>
                  <p className="mt-0.5 truncate pl-4 text-[11px] tabular-nums text-ink/40">
                    {isNum(g.every) && g.list.length > 1 ? `约每 ${Math.max(1, Math.round(g.every / 60))} 分钟一次 · ` : ''}最近 {isNum(g.latest.elapsedSecond) ? clock(g.latest.elapsedSecond) : timeOf(g.latest.timestamp)}
                  </p>
                </li>
              ))}
              {!evList.length && <li className="py-1 text-ink/35">还没有提醒</li>}
            </ul>
          </section>
        </aside>
      </div>

      {/* ============================================================ bottom strip */}
      <div className="ov-panel grid items-end gap-x-8 gap-y-4 border-t border-[#EAE7DF] pt-3 md:grid-cols-[150px_minmax(0,1fr)] xl:grid-cols-[150px_minmax(0,1fr)_auto]">
        <div className="flex flex-col justify-between gap-3 self-stretch pb-[2px] pt-6">
          <div>
            <Kpi label="高风险时长" value={isNum(sum?.highRiskDurationSeconds) ? clock(sum?.highRiskDurationSeconds) : '—'} tone={sum?.highRiskDurationSeconds ? 'risk' : undefined} />
          </div>
          <div>
            <Kpi label="平均风险" value={isNum(sum?.averageRisk) ? Math.round(sum!.averageRisk!) : '—'} />
          </div>
        </div>

        <section className="min-w-0">
          <Eyebrow title="疲劳阶段" meta={chapters.length > MAX_CHAPTERS ? `最近 ${MAX_CHAPTERS} 段 / 共 ${chapters.length} 段` : undefined} />
          {shownChapters.length ? (
            <ol className="flex items-end">
              {shownChapters.map((ch, i) => {
                const st = STAGES.find((x) => x.key === ch.stage)
                const current = i === shownChapters.length - 1
                const span = (current && isNum(elapsed) ? elapsed : ch.to) - ch.from
                return (
                  <li key={`${ch.stage}-${ch.from}`} title={`${st?.text ?? ch.stage} · ${clock(ch.from)} 起 · 持续 ${clock(span)}`} className="flex min-w-0 flex-1 flex-col items-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/myoguard/pose-${POSE_OF[ch.stage] ?? 'upright'}.webp`} alt="" className={clsx('h-[50px] w-auto transition-opacity', current ? 'opacity-100' : 'opacity-75')} />
                    <span className={clsx('mt-1.5 w-full', current ? 'h-[4px]' : 'h-[2px]')} style={{ background: st?.color ?? '#CFEBE5' }} />
                    <p className={clsx('mt-1 max-w-full truncate text-[11px]', current ? (ch.stage === 'HIGH_RISK' ? 'text-[#B8625C]' : 'text-ink') : 'text-ink/55')}>{st?.text ?? ch.stage}</p>
                    <p className="max-w-full truncate text-[10px] tabular-nums text-ink/40">{current ? `持续 ${clock(span)}` : clock(ch.from)}</p>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="flex h-[50px] items-center text-[12px] text-ink/35">还没有阶段数据</p>
          )}
        </section>

        <section className="min-w-0 md:col-span-2 xl:col-span-1">
          <Eyebrow title={latestIv?.title ?? '干预建议'} meta={ivList.length ? `建议 ${ivList.length} 次 · 完成 ${ivDone}` : undefined} />
          {moves.length ? (
            <ol className="flex items-end gap-4">
              {moves.map((m) => (
                <li key={m.key} className="flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/myoguard/act-${m.key}.webp`} alt="" className={clsx('h-[50px] w-auto', latestIv?.status === 'COMPLETED' ? 'opacity-50' : 'opacity-100')} />
                  <p className="mt-1.5 text-[11px] text-ink/60">{m.text}</p>
                </li>
              ))}
              {isNum(latestIv?.durationMinutes) && <li className="pb-0.5 text-[11px] tabular-nums text-ink/45">{latestIv!.durationMinutes} 分钟</li>}
            </ol>
          ) : (
            <p className="flex h-[50px] max-w-[260px] items-center text-[12px] leading-snug text-ink/45">{latestIv?.content ?? '还没有干预'}</p>
          )}
        </section>
      </div>
      <div className="-mt-1 flex items-center justify-between gap-4 text-[10px]">
        <p className="text-ink/30">{DISCLAIMER}</p>
        {todos[0] && (
          <Link href={todos[0].href} className={clsx('shrink-0 transition-colors hover:text-teal', todos[0].alert ? 'text-[#B8625C]' : 'text-ink/50')}>
            {todos[0].text} →
          </Link>
        )}
      </div>
    </div>
  )
}
