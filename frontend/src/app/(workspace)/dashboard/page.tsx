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
import { Term } from '@/components/workspace/ui'
import { ButtonLink, ErrorState, RISK_DOT, riskLevelOf } from '@/components/workspace/ui'
import { clock, sessionHref, sessionName, shortId, timeOf } from '@/components/workspace/context'
import OverviewFigure from '@/components/workspace/OverviewFigure'
import type { WaveSeries } from '@/hooks/useSessionSocket'
import { C } from '@/components/workspace/palette'

let introPlayed = false

const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null
const SOURCE_LABEL: Record<string, string> = { SIMULATION: '仿真数据', DEVICE: '设备实测', FILE_IMPORT: 'CSV 导入', REPLAY: '回放' }
const LEVEL_TEXT: Record<RiskLevel, string> = { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险' }
const STAGES: { key: FatigueStage; text: string; color: string }[] = [
  { key: 'NORMAL', text: '正常', color: C.teal200 },
  { key: 'STABLE', text: '稳定', color: C.teal400 },
  { key: 'MILD_FATIGUE', text: '轻度疲劳', color: C.teal },
  { key: 'FATIGUE_ACCUMULATION', text: '疲劳累积', color: C.teal700 },
  { key: 'HIGH_RISK', text: '高风险', color: C.risk },
  { key: 'RECOVERY', text: '恢复', color: C.lime }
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
      <p className="text-[11px] tracking-[0.12em] text-ink-3">{title}</p>
      {meta && <p className="truncate text-[11px] tabular-nums text-ink-3">{meta}</p>}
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
  if (!all.length) return <div className="flex items-center text-[11px] text-ink-3" style={{ height }}>还没有数据</div>
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden>
      {bands.map((b) => (
        <line key={b} x1={0} x2={100} y1={y(b)} y2={y(b)} stroke={C.g250} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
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
    <div className="ov-kpi min-w-0">
      <p className="truncate text-[11px] text-ink-3">{label}</p>
      <p className={clsx('mt-1 truncate text-[19px] font-medium leading-none tabular-nums tracking-tight', tone === 'risk' ? 'text-risk-ink' : 'text-ink')}>
        {value}
        {unit && value !== '—' && <span className="ml-1 text-[11px] font-normal text-ink-3">{unit}</span>}
      </p>
    </div>
  )
}

function Meter({ value, color = 'bg-teal' }: { value: number; color?: string }) {
  return (
    <span className="relative block h-[2px] w-full bg-rule">
      <span className={clsx('absolute inset-y-0 left-0 transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  )
}


/** the live 12-channel sEMG overlaid as one ribbon (last 3 s); CH1–CH6 mint, CH7–CH12 lime */
// same rule as backend detect_multipeak (paper 4.7), run on the live display stream
function lowpass(x: number[], fs: number, fc: number) {
  const k = Math.tan((Math.PI * fc) / fs)
  const q = Math.SQRT1_2
  const nrm = 1 / (1 + k / q + k * k)
  const b0 = k * k * nrm
  const a1 = 2 * (k * k - 1) * nrm
  const a2 = (1 - k / q + k * k) * nrm
  const run = (src: number[]) => {
    const y = new Array<number>(src.length)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < src.length; i++) {
      const v = b0 * src[i] + 2 * b0 * x1 + b0 * x2 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = src[i]
      y2 = y1
      y1 = v
      y[i] = v
    }
    return y
  }
  return run(run(x).reverse()).reverse()
}
const median = (a: number[]) => {
  const v = [...a].sort((p, q) => p - q)
  return v.length ? v[v.length >> 1] : 0
}
function multiPeaks(low: number[], fs: number) {
  const base = median(low.map(Math.abs))
  const mad = median(low.map((v) => Math.abs(Math.abs(v) - base))) + 1e-12
  const thr = base + 5 * 1.4826 * mad
  const prom = 2 * 1.4826 * mad
  const dist = Math.max(1, Math.round(0.06 * fs))
  const peaks: number[] = []
  for (let i = 1; i < low.length - 1; i++) {
    if (low[i] < thr || low[i] < low[i - 1] || low[i] < low[i + 1]) continue
    if (low[i] - Math.min(...low.slice(Math.max(0, i - dist), i + dist + 1)) < prom) continue
    const last = peaks[peaks.length - 1]
    if (last !== undefined && i - last < dist) {
      if (low[i] > low[last]) peaks[peaks.length - 1] = i
      continue
    }
    peaks.push(i)
  }
  const gap = Math.round(0.25 * fs)
  const events: number[][] = []
  for (const pk of peaks) {
    const e = events[events.length - 1]
    if (e && pk - e[e.length - 1] <= gap) e.push(pk)
    else events.push([pk])
  }
  return { peaks, multi: events.filter((e) => e.length >= 2) }
}

function PeakTrace({ getWaveform }: { getWaveform: () => WaveSeries }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const getRef = useRef(getWaveform)
  getRef.current = getWaveform
  useEffect(() => {
    const cv = ref.current
    const g = cv?.getContext('2d')
    if (!cv || !g) return
    let raf = 0
    let last = 0
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      if (t - last < 120) return
      last = t
      const dpr = window.devicePixelRatio || 1
      const w = cv.clientWidth
      const h = cv.clientHeight
      if (cv.width !== Math.round(w * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const mid = h * 0.62
      g.strokeStyle = 'rgba(31,42,40,0.12)'
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(0, mid)
      g.lineTo(w, mid)
      g.stroke()
      const { rate, channels } = getRef.current()
      const keys = Object.keys(channels)
      const shown = Math.round(rate * 3)
      const len = keys.length ? Math.min(...keys.map((k) => channels[k].length)) : 0
      if (len < shown) return
      const m = Math.min(len, Math.round(rate * 4))
      const avg = new Array<number>(m).fill(0)
      for (const k of keys) {
        const a = channels[k]
        for (let i = 0; i < m; i++) avg[i] += a[a.length - m + i][1] / keys.length
      }
      const low = lowpass(avg, rate, 20).slice(-shown)
      const { peaks, multi } = multiPeaks(low, rate)
      const top = Math.max(1e-12, ...low.map(Math.abs))
      const X = (i: number) => (i / (shown - 1)) * w
      const Y = (v: number) => mid - (v / top) * h * 0.5
      g.fillStyle = 'rgba(184,98,92,0.12)'
      for (const e of multi) {
        const x0 = X(e[0] - rate * 0.05)
        g.fillRect(x0, 0, X(e[e.length - 1] + rate * 0.05) - x0, h)
      }
      g.strokeStyle = C.teal700
      g.lineWidth = 1.2
      g.beginPath()
      low.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))))
      g.stroke()
      const inMulti = new Set(multi.flat())
      for (const pk of peaks) {
        const x = X(pk)
        const y = Math.max(5, Y(low[pk]) - 3)
        g.fillStyle = inMulti.has(pk) ? C.risk : 'rgba(47,127,120,0.55)'
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x - 3, y - 5)
        g.lineTo(x + 3, y - 5)
        g.closePath()
        g.fill()
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} aria-hidden className="h-full w-full" />
}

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
// time share of 5–10 Hz multi-peak fatigue patterns per phase, InfoMat Fig.5J
const MP_PHASES: { text: string; stages: FatigueStage[]; paper: number; paperText: string }[] = [
  { text: '疲劳前', stages: ['NORMAL', 'STABLE'], paper: 0.06, paperText: '≈6%' },
  { text: '累积期', stages: ['MILD_FATIGUE', 'FATIGUE_ACCUMULATION'], paper: 0.155, paperText: '15–16%' },
  { text: '后期', stages: ['HIGH_RISK'], paper: 0.12, paperText: '≈12%' }
]
const MP_MAX = 0.2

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
  const forecast = useApi(() => (id ? api.sessions.riskForecast(id) : null), [id], slow)
  const fc = forecast.data?.available ? forecast.data : null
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
  const early = useApi(() => (id ? api.sessions.analysis(id, { page: 1, pageSize: 1000 }) : null), [id])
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
  const mpWins = [...new Map([...asList<Win>(early.data), ...wins].map((w) => [w.analysisId, w])).values()]
  const mpPhase = MP_PHASES.map((ph) => mean(mpWins.filter((w) => w.stage && ph.stages.includes(w.stage)).map((w) => w.features?.multiPeakRatio).filter(isNum)))
  const mpNow = mean(wins.slice(-10).map((w) => w.features?.multiPeakRatio).filter(isNum))
  const tlRaw = riskTl.data
  const tl: RiskTimelinePoint[] = Array.isArray(tlRaw) ? tlRaw : tlRaw?.points ?? []
  const sum = asum.data as (AnalysisSummary & { averageRisk?: number; maxRisk?: number; lowConfidenceWindows?: number }) | null | undefined
  const evList = asList<RiskEvent>(events.data).sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  const ivList = asList<Intervention>(ivs.data)
  const c = cmp.data as Cmp | null | undefined
  const deviceList = asList<Device>(devices.data)
  const online = deviceList.filter((d) => d.status === 'ONLINE')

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
  const ivExpired = ivList.filter((x) => x.status === 'EXPIRED').length
  const [ivBusy, setIvBusy] = useState(false)
  const actIv = async () => {
    const iv = ivList.find((x) => x.status === 'SUGGESTED' || x.status === 'IN_PROGRESS')
    if (!iv || ivBusy) return
    setIvBusy(true)
    try {
      if (iv.status === 'SUGGESTED') await api.interventions.start(iv.interventionId)
      else await api.interventions.complete(iv.interventionId)
      await ivs.reload()
    } finally {
      setIvBusy(false)
    }
  }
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

  // ---------------------------------------------------------------- entrance choreography (first visit in a tab only;
  // coming back to the overview shows it as it was, without the plate flying in again)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || !ready || introPlayed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: () => void (introPlayed = true) })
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
  const openIv = ivList.find((x) => x.status === 'SUGGESTED' || x.status === 'IN_PROGRESS')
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
          {target?.sourceType && <span className="rounded-full bg-g-150 px-2 py-px text-[11px] font-normal text-ink-2">{SOURCE_LABEL[target.sourceType] ?? target.sourceType}</span>}
          {isNum(target?.timeScale) && target!.timeScale! > 1 && <span className="rounded-full bg-g-150 px-2 py-px text-[11px] font-normal tabular-nums text-ink-2">时间加速 ×{target!.timeScale}</span>}
        </h1>
        <div className="ml-auto flex items-center gap-5 text-[12px] text-ink-3">
          <span className="flex items-center gap-1.5" title={SERVICES.map(([k, l]) => `${l} ${(s?.services as Record<string, string> | undefined)?.[k] ?? '—'}`).join(' · ')}>
            <span className={clsx('h-1.5 w-1.5 rounded-full', s ? (servicesUp === SERVICES.length ? 'bg-teal' : 'bg-risk') : 'bg-ink/20')} />
            服务 {s ? `${servicesUp}/${SERVICES.length}` : '—'}
          </span>
          <span className="tabular-nums">设备 {online.length}/{deviceList.length}</span>
          <span className="w-[62px] tabular-nums text-ink-2">{nowText}</span>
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
            <p className="text-[11px] tracking-[0.24em] text-ink-3">疲劳风险</p>
            <p className={clsx('mt-1 text-[80px] font-extralight leading-[0.86] tracking-[-0.05em] tabular-nums 2xl:text-[136px]', level === 'HIGH' ? 'text-risk-ink' : 'text-ink')}>{shown ?? '—'}</p>
            <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-3">
              <span className={clsx('rounded-full px-2.5 py-0.5 text-[11px]', level === 'HIGH' ? 'bg-risk text-white' : 'bg-ink/[0.06] text-ink-2')}>{level ? LEVEL_TEXT[level] : '无评分'}</span>
              {stageText !== '—' && stageText !== (level ? LEVEL_TEXT[level] : '') && <span className="text-ink-3">{stageText}</span>}
            </p>
            <div className="mt-5 flex gap-6 text-[11px] text-ink-3">
              <span>
                <span className="mr-1.5 inline-block h-[2px] w-3 -translate-y-[3px] bg-lime" />
                疲劳概率 <span className="tabular-nums text-ink">{pct(fatigue, 0)}</span>
              </span>
              {fc && (
                <span title={`盘古预测大模型 ${fc.model ?? ''} · 留出会话平均误差 ${fc.maeMinutes ?? '—'} 分钟`}>
                  {fc.beyondHorizon ? `${Math.round(fc.horizonMinutes ?? 0)} 分钟内` : '预计'}
                  <span className="mx-1 tabular-nums text-ink">{fc.beyondHorizon ? '不会' : Math.max(1, Math.round(fc.minutesToHigh ?? 0))}</span>
                  {fc.beyondHorizon ? '进入高风险' : '分钟后进入高风险'} · 盘古预测
                </span>
              )}
            </div>
          </div>

          {/* seated plate: lumbar tint follows the sitting-duration risk factor */}
          <div className="ov-hero pointer-events-none absolute left-8 top-[max(33%,200px)] hidden xl:block">
            <p className="text-[11px] tracking-[0.24em] text-ink-3">连续久坐</p>
            <p className="mt-1 text-[30px] font-extralight leading-none tabular-nums tracking-tight text-ink">
              {isNum(elapsed) ? (
                <>
                  {elapsed >= 3600 && (
                    <>
                      {Math.floor(elapsed / 3600)}
                      <span className="ml-1 mr-2 text-[13px] text-ink-3">小时</span>
                    </>
                  )}
                  {Math.floor((elapsed % 3600) / 60)}
                  <span className="ml-1 text-[13px] text-ink-3">分</span>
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
            <p className="-mt-6 text-[11px] text-ink-3">
              久坐负荷 <span className={clsx('tabular-nums', (sitLoad ?? 0) >= 0.6 ? 'text-risk-ink' : 'text-ink-2')}>{sitLoad !== null ? Math.round(sitLoad * 100) : '—'}</span>
            </p>
          </div>

          {/* stretch plate: comes forward when a break is due */}
          <div className="ov-hero pointer-events-none absolute right-8 top-[36%] hidden w-[96px] text-right xl:block min-[1400px]:w-[118px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/myoguard/stretch.webp" alt="" className="ml-auto w-full transition-opacity duration-700" style={{ opacity: openIv || level === 'HIGH' ? 1 : 0.35 }} />
            <p className="mt-2 text-[11px] tracking-[0.24em] text-ink-3">休息建议</p>
            <p className={clsx('mt-1 text-[13px] leading-snug', openIv || level === 'HIGH' ? 'text-risk-ink' : 'text-ink-3')}>
              {openIv?.title ?? (level === 'HIGH' ? '建议起身活动' : '暂无')}
            </p>
            {sinceAlert !== null && <p className="mt-1 whitespace-nowrap text-[11px] tabular-nums text-ink-3">距上次提醒 {sinceAlert} 分钟</p>}
          </div>

          <div className="pointer-events-none absolute right-8 top-7 text-right">
            <p className="flex items-center justify-end gap-2 text-[11px] tracking-[0.24em] text-ink-3">
              {isLive && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-lime" />}
              {isLive ? '实时 LIVE' : '未在采集'}
            </p>
            <p className="mt-1 text-[26px] font-extralight tabular-nums tracking-tight text-ink">{isNum(elapsed) ? clock(elapsed) : '—'}</p>
          </div>

          <p className="pointer-events-none absolute bottom-5 left-8 text-[11px] tracking-[0.16em] text-ink-3">
            L4–L5 · 12 CH · {target?.samplingRate ?? '—'} Hz
          </p>
          <p className="pointer-events-none absolute bottom-5 right-8 text-[11px] tabular-nums tracking-[0.16em] text-ink-3">
            信号质量 SQI <span className="text-ink">{num(sqi?.sqi, 0)}</span>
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
            <Spark series={[thin(riskSeries, 140)]} colors={[level === 'HIGH' ? C.risk : C.teal]} height={64} bands={[30, 60]} range={[0, 100]} />
          </section>

          <section>
            <Eyebrow title="风险因子" />
            <ul className="space-y-2.5">
              {factors.map((f) => (
                <li key={f.name} className="text-[12px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <Term className="truncate text-ink-2" text={RISK_FACTOR_TEXT[f.name] ?? f.name} />
                    {f.name === 'BASELINE_DEVIATION' && !f.weight ? <span className="shrink-0 text-ink-3">{target?.status === 'RUNNING' ? '基线校准中' : '未建立基线'}</span> : <span className="shrink-0 tabular-nums text-ink-2">{num((f.normalized ?? 0) * 100, 0)}</span>}
                  </div>
                  <div className="mt-1.5">
                    <Meter value={(f.normalized ?? 0) * 100} color={(f.normalized ?? 0) >= 0.6 ? 'bg-risk' : 'bg-teal'} />
                  </div>
                </li>
              ))}
              {!factors.length && <li className="text-[12px] text-ink-3">还没有风险因子</li>}
            </ul>
          </section>

          <section>
            <Eyebrow title="多峰疲劳指纹" meta="5–10 Hz" />
            <div className="h-[34px]">
              <PeakTrace getWaveform={live.getWaveform} />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-[24px] font-extralight leading-none tabular-nums text-ink">
                {isNum(mpNow) ? num(mpNow * 100, 1) : '—'}
                <span className="ml-1 text-[11px] text-ink-3">% 多峰占比</span>
              </p>
              <p className="truncate text-[11px] text-ink-3">柱 本会话 · 虚线 论文 Fig.5J</p>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-3">
              {MP_PHASES.map((ph, i) => {
                const v = mpPhase[i]
                const cur = !!stage && ph.stages.includes(stage)
                return (
                  <div key={ph.text} className="min-w-0">
                    <div className="relative h-[28px] border-b border-rule">
                      {isNum(v) && <span className={clsx('absolute bottom-0 left-1/2 w-3 -translate-x-1/2 rounded-t-[2px]', cur ? 'bg-risk' : 'bg-teal-400')} style={{ height: `${Math.min(1, v / MP_MAX) * 100}%` }} />}
                      <span className="absolute left-[16%] right-[16%] border-t border-dashed border-ink/45" style={{ bottom: `${(ph.paper / MP_MAX) * 100}%` }} />
                    </div>
                    <p className={clsx('mt-1 text-center text-[11px]', cur ? 'text-ink' : 'text-ink-3')}>{ph.text}</p>
                    <p className="text-center text-[11px] tabular-nums text-ink-3">
                      {isNum(v) ? `${num(v * 100, 1)}%` : '—'} / {ph.paperText}
                    </p>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="min-w-0">
            <Eyebrow title="风险提醒" meta={evList.length ? `共 ${evList.length} 次` : undefined} />
            <ul className="text-[12px]">
              {alertGroups.slice(0, 3).map((g) => (
                <li key={g.title} className="border-b border-rule py-1.5 last:border-b-0">
                  <div className="flex items-baseline gap-2.5">
                    <span className={clsx('h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full', (g.latest.riskLevel ?? g.latest.level) === 'HIGH' ? 'bg-risk' : 'bg-teal')} />
                    <span className="min-w-0 flex-1 truncate text-ink-2">{g.title}</span>
                    <span className="shrink-0 tabular-nums text-ink-3">{g.list.length} 次</span>
                  </div>
                  <p className="mt-0.5 truncate pl-4 text-[11px] tabular-nums text-ink-3">
                    {isNum(g.every) && g.list.length > 1 ? `约每 ${Math.max(1, Math.round(g.every / 60))} 分钟一次 · ` : ''}最近 {isNum(g.latest.elapsedSecond) ? clock(g.latest.elapsedSecond) : timeOf(g.latest.timestamp)}
                  </p>
                </li>
              ))}
              {!evList.length && <li className="py-1 text-ink-3">还没有提醒</li>}
            </ul>
          </section>
        </aside>
      </div>

      {/* ============================================================ bottom strip */}
      <div className="ov-panel grid items-end gap-x-8 gap-y-4 border-t border-rule pt-3 md:grid-cols-[150px_minmax(0,1fr)] xl:grid-cols-[150px_minmax(0,1fr)_auto]">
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
                    <span className={clsx('mt-1.5 w-full', current ? 'h-[4px]' : 'h-[2px]')} style={{ background: st?.color ?? C.teal200 }} />
                    <p className={clsx('mt-1 max-w-full truncate text-[11px]', current ? (ch.stage === 'HIGH_RISK' ? 'text-risk-ink' : 'text-ink') : 'text-ink-3')}>{st?.text ?? ch.stage}</p>
                    <p className="max-w-full truncate text-[11px] tabular-nums text-ink-3">{current ? `持续 ${clock(span)}` : clock(ch.from)}</p>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="flex h-[50px] items-center text-[12px] text-ink-3">还没有阶段数据</p>
          )}
        </section>

        <section className="min-w-0 md:col-span-2 xl:col-span-1">
          <Eyebrow title={latestIv?.title ?? '干预建议'} meta={
              latestIv && (latestIv.status === 'SUGGESTED' || latestIv.status === 'IN_PROGRESS') ? (
                <button type="button" disabled={ivBusy} onClick={() => void actIv()} className="rounded-full border border-risk/50 px-2.5 py-px text-[11px] text-risk-ink transition-colors hover:bg-risk hover:text-white disabled:opacity-50">
                  {latestIv.status === 'SUGGESTED' ? '开始干预' : '完成干预'}
                </button>
              ) : ivList.length ? (
                `完成 ${ivDone} · 过期 ${ivExpired}`
              ) : undefined
            }
          />
          {moves.length ? (
            <ol className="flex items-end gap-4">
              {moves.map((m) => (
                <li key={m.key} className="flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/myoguard/act-${m.key}.webp`} alt="" className={clsx('h-[50px] w-auto', latestIv?.status === 'COMPLETED' ? 'opacity-50' : 'opacity-100')} />
                  <p className="mt-1.5 text-[11px] text-ink-3">{m.text}</p>
                </li>
              ))}
              {isNum(latestIv?.durationMinutes) && <li className="pb-0.5 text-[11px] tabular-nums text-ink-3">{latestIv!.durationMinutes} 分钟</li>}
            </ol>
          ) : (
            <p className="flex h-[50px] max-w-[260px] items-center text-[12px] leading-snug text-ink-3">{latestIv?.content ?? '还没有干预'}</p>
          )}
        </section>
      </div>
      <div className="-mt-1 flex items-center justify-between gap-4 text-[11px]">
        <p className="text-ink-4">{DISCLAIMER}</p>
        {todos[0] && (
          <Link href={todos[0].href} className={clsx('shrink-0 transition-colors hover:text-teal', todos[0].alert ? 'text-risk-ink' : 'text-ink-3')}>
            {todos[0].text} →
          </Link>
        )}
      </div>
    </div>
  )
}
