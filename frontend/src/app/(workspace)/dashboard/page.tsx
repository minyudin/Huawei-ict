'use client'
// =============================================================================
// Overview (/dashboard). Top to bottom: a light-teal stage in the landing figure's language — one big number (the
// fatigue risk score), the front-view body, four callouts on elbow leader lines, today's line and the primary
// actions — then the 7-day risk trend, recent sessions next to a to-do list, and today's timeline.
// Below the stage there are no cards: hairlines and spacing only.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { gsap } from 'gsap'
import { api, asList } from '@/lib/api'
import type { Baseline, ChannelType, Device, FatigueStage, FeatureSet, RiskLevel, SessionDetail, SignalQuality } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { STAGE_META, pct } from '@/lib/format'
import { ArrowLink, Bar, ButtonLink, ErrorState, RISK_DOT, RiskText, Section, StatusText, riskLevelOf } from '@/components/workspace/ui'
import BodyFigure, { RING, ringPoint } from '@/components/workspace/BodyFigure'
import { clock, sessionHref, sessionName, shortId, spoken, timeOf } from '@/components/workspace/context'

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

// ------------------------------------------------------------------ stage: one number, the body, three callouts
// Layout units: an 800 × 460 canvas (scales with the column). Hero text at the left, the front-view body
// (viewBox 40 90 650 1265) at 0.34× in the middle, callouts with elbow leader lines like the landing figure.
// Anatomical convention: the subject's right is on the viewer's left.
const W = 800
const H = 460
const BODY = { x: 292, y: 12, s: 0.34 }
const at = (x: number, y: number): [number, number] => [BODY.x + (x - 40) * BODY.s, BODY.y + (y - 90) * BODY.s]
const ringAt = (x: number, back = false) => at(...ringPoint(x, back))
const EDGE = { left: 236, right: 556 }

interface Callout {
  key: string
  side: 'left' | 'right'
  anchor: [number, number]
  y: number
  title: string
  sub?: string
  rows: [string, React.ReactNode][]
  foot?: React.ReactNode
}

function linePoints(c: Callout) {
  const [ax, ay] = c.anchor
  const dir = c.side === 'left' ? -1 : 1
  const edge = EDGE[c.side]
  return `${ax},${ay} ${ax + dir * 14},${ay} ${edge - dir * 14},${c.y} ${edge},${c.y}`
}

function CalloutBody({ c }: { c: Callout }) {
  return (
    <div className="stage-callout">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">{c.title}</p>
        {c.sub && <p className="text-[11px] text-ink/40">{c.sub}</p>}
      </div>
      <dl className="mt-1">
        {c.rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-b border-ink/[0.08] py-1.5 text-[12px]">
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

const LEVEL_TEXT: Record<RiskLevel, string> = { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险' }
const LEVEL_CLS: Record<RiskLevel, string> = { LOW: 'text-[#2F7F78]', MEDIUM: 'text-[#2F7F78]', HIGH: 'text-[#9E4A44]' }

/** the big number counts up from 0 whenever its target changes (skipped under reduced motion) */
function useCountUp(target: number | null) {
  const [shown, setShown] = useState<number | null>(target)
  useEffect(() => {
    if (target === null) {
      setShown(null)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(target)
      return
    }
    const o = { v: 0 }
    const tw = gsap.to(o, { v: target, duration: 1.1, ease: 'power2.out', onUpdate: () => setShown(Math.round(o.v)) })
    return () => {
      tw.kill()
    }
  }, [target])
  return shown
}

function Stage({
  session,
  features,
  quality,
  riskScore,
  riskLevel,
  fatigue,
  stage,
  modelVersion,
  live,
  ready,
  todaySessions,
  todaySeconds,
  onlineDevices,
  deviceCount
}: {
  session: SessionDetail | null
  features: FeatureSet | null | undefined
  quality: SignalQuality | null | undefined
  riskScore: number | null | undefined
  riskLevel: RiskLevel | null
  fatigue: number | null | undefined
  stage?: FatigueStage | null
  modelVersion?: string | null
  live: boolean
  ready: boolean
  todaySessions: number | null
  todaySeconds: number
  onlineDevices: number | null
  deviceCount: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const rSqi = sideSqi(quality, RIGHT_CH)
  const lSqi = sideSqi(quality, LEFT_CH)
  const score = typeof riskScore === 'number' ? Math.round(riskScore) : null
  const shown = useCountUp(ready ? score : null)

  // entrance, once the data is there: body rises, leader lines draw, callouts and text fade in
  useEffect(() => {
    const el = ref.current
    if (!el || !ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power2.out' } })
      tl.from('.stage-text', { opacity: 0, y: 12, duration: 0.5 })
        .from('.stage-body', { opacity: 0, y: 18, duration: 0.7 }, 0.05)
        .add(() => {
          el.querySelectorAll<SVGPolylineElement>('.stage-line').forEach((l) => {
            const len = l.getTotalLength()
            gsap.fromTo(l, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.6, ease: 'power1.inOut' })
          })
        }, 0.35)
        .from('.stage-dot', { scale: 0, transformOrigin: 'center', duration: 0.3, stagger: 0.08 }, 0.5)
        .from('.stage-callout', { opacity: 0, y: 8, duration: 0.45, stagger: 0.1 }, 0.7)
    }, el)
    return () => ctx.revert()
  }, [ready])

  const callouts: Callout[] = [
    {
      key: 'right',
      side: 'left',
      anchor: at(284, 525),
      y: 300,
      title: '右侧竖脊肌',
      sub: 'CH7–CH12',
      rows: [
        ['RMS', <Unit key="r" v={uv(features?.rmsRight)} u="µV" />],
        ['MDF', <Unit key="m" v={num(features?.mdfRight)} u="Hz" />]
      ],
      foot: <Bar value={rSqi} ticks={[40, 70]} />
    },
    {
      key: 'patch',
      side: 'right',
      anchor: ringAt(RING.cx + 40, true),
      y: 40,
      title: '12 通道贴片',
      sub: '背侧 L4–L5',
      rows: [
        ['整体信号质量', num(quality?.sqi, 0)],
        ['良好电极', typeof quality?.goodChannels === 'number' ? `${quality.goodChannels} / ${quality.totalChannels ?? 12}` : '—'],
        ['AI 模型', modelVersion ?? '—']
      ]
    },
    {
      key: 'left',
      side: 'right',
      anchor: at(444, 525),
      y: 212,
      title: '左侧竖脊肌',
      sub: 'CH1–CH6',
      rows: [
        ['RMS', <Unit key="r" v={uv(features?.rmsLeft)} u="µV" />],
        ['MDF', <Unit key="m" v={num(features?.mdfLeft)} u="Hz" />]
      ],
      foot: <Bar value={lSqi} ticks={[40, 70]} />
    },
    {
      key: 'fatigue',
      side: 'right',
      anchor: ringAt(RING.cx + 70),
      y: 372,
      title: 'AI 判断',
      sub: live ? '实时' : session ? '最近一次' : undefined,
      rows: [
        ['疲劳阶段', stage ? STAGE_META[stage]?.text ?? stage : '—'],
        ['疲劳概率', pct(fatigue)],
        ['左右对称性', num(features?.symmetryIndex, 2)]
      ]
    }
  ]

  const todayLine = ready
    ? [
        todaySessions ? `今天监测 ${todaySessions} 次` : '今天还没有监测',
        todaySeconds > 0 ? `累计 ${spoken(todaySeconds)}` : null,
        onlineDevices !== null ? `${onlineDevices} / ${deviceCount} 台设备在线` : null
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const hero = (
    <div className="stage-text">
      <p className="text-[12px] text-ink/50">
        {session ? (
          <>
            {live ? '正在监测' : '最近一次'} · {sessionName(session)} <span className="tabular-nums">{shortId(session.sessionId)}</span> · {timeOf(session.startTime || session.createdAt)}
          </>
        ) : (
          '腰部肌肉状态'
        )}
      </p>
      {score !== null ? (
        <>
          <div className="mt-3 flex items-baseline gap-3">
            <span className={clsx('text-[72px] font-medium leading-none tabular-nums tracking-tight', riskLevel ? LEVEL_CLS[riskLevel] : 'text-ink')}>{shown ?? 0}</span>
            <span className="flex items-center gap-1.5 text-[15px] text-ink/75">
              <span className={clsx('h-2 w-2 rounded-full', riskLevel ? RISK_DOT[riskLevel] : 'bg-ink/25', live && 'animate-pulse-dot')} />
              {riskLevel ? LEVEL_TEXT[riskLevel] : '风险评分'}
            </span>
          </div>
          <p className="mt-2 text-[13px] text-ink/55">
            {live ? `已持续 ${clock(session?.durationSeconds)} · 风险评分 0–100，实时更新` : '疲劳风险评分 0–100，来自最近一次监测'}
          </p>
        </>
      ) : (
        <>
          <p className="mt-3 text-[30px] font-medium leading-tight text-ink">{ready ? '还没有风险评分' : '\u00a0'}</p>
          <p className="mt-2 max-w-[240px] text-[13px] leading-relaxed text-ink/55">{ready ? '开始一次监测，贴片采集 12 通道肌电后，这里会显示腰肌疲劳风险。' : ''}</p>
        </>
      )}
      <p className="mt-4 text-[13px] text-ink/60">{todayLine}</p>
      <div className="mt-6 flex items-center gap-3">
        <ButtonLink href={live && session ? sessionHref(session) : '/start'}>{live ? '进入实时视图' : '开始监测'}</ButtonLink>
        <ButtonLink href={session && !live ? sessionHref(session) : '/history'} variant="secondary">
          {session && !live ? '查看报告' : '会话记录'}
        </ButtonLink>
      </div>
    </div>
  )

  const figure = (
    <div className="stage-body relative">
      <span className="absolute left-0 top-0 text-[11px] text-ink/35">右 R</span>
      <span className="absolute right-0 top-0 text-[11px] text-ink/35">左 L</span>
      <BodyFigure level={riskLevel} live={live} />
    </div>
  )

  return (
    <div
      ref={ref}
      className="relative -mx-6 overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#D4ECE6_0%,#E8F4F0_48%,#F7F6F1_100%)] px-6 py-8 md:-mx-10 md:px-10 md:py-10"
    >
      {/* md+: fixed canvas with leader lines */}
      <div className="relative hidden aspect-[800/460] md:block">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
          {callouts.map((c) => (
            <polyline key={c.key} className="stage-line" points={linePoints(c)} fill="none" stroke="#50B9AF" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <div className="absolute left-0 top-0" style={{ width: `${(EDGE.left / W) * 100}%` }}>
          {hero}
        </div>
        <div className="absolute" style={{ left: `${(BODY.x / W) * 100}%`, top: `${(BODY.y / H) * 100}%`, width: `${((650 * BODY.s) / W) * 100}%` }}>
          {figure}
        </div>
        {callouts.map((c) => (
          <span
            key={`dot-${c.key}`}
            aria-hidden
            className="stage-dot absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal ring-4 ring-white"
            style={{ left: `${(c.anchor[0] / W) * 100}%`, top: `${(c.anchor[1] / H) * 100}%` }}
          />
        ))}
        {callouts.map((c) => (
          <div
            key={c.key}
            className="absolute"
            style={{
              top: `${((c.y - 12) / H) * 100}%`,
              width: `${((c.side === 'left' ? EDGE.left : W - EDGE.right) / W) * 100}%`,
              ...(c.side === 'left' ? { left: 0 } : { right: 0 })
            }}
          >
            <CalloutBody c={c} />
          </div>
        ))}
      </div>

      {/* small screens: text, figure, callouts stacked */}
      <div className="md:hidden">
        {hero}
        <div className="relative mx-auto mt-8 w-[200px]">{figure}</div>
        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          {callouts.map((c) => (
            <CalloutBody key={c.key} c={c} />
          ))}
        </div>
      </div>

      <p className="mt-6 text-[11px] text-ink/40 md:mt-0">
        贴片贴在背侧 L4–L5，正面以腰部环线表示（虚线为背侧）；腹斜肌颜色随风险等级变化；受试者右侧在画面左边。
      </p>
    </div>
  )
}

// ------------------------------------------------------------------ 7-day risk
const dayKeyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** one column per day: bar height is the day's highest risk score (0–100), colour its level; count underneath */
function WeekRisk({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i))
  const stats = days.map((d) => {
    const own = sessions.filter((x) => {
      const t = Date.parse(x.startTime || x.createdAt || '')
      return Number.isFinite(t) && dayKeyOf(new Date(t)) === dayKeyOf(d)
    })
    const risks = own.map((x) => x.latestRiskScore).filter((x): x is number => typeof x === 'number')
    const secs = own.reduce((acc, x) => acc + (x.durationSeconds ?? 0), 0)
    return { d, n: own.length, max: risks.length ? Math.max(...risks) : null, secs }
  })
  const HEIGHT = 160
  return (
    <Section title="近 7 天" meta="柱高为当天最高风险评分，颜色为风险等级">
      <div className="relative" style={{ height: HEIGHT }}>
        {[70, 40].map((t) => (
          <div key={t} className="absolute inset-x-0 flex items-center gap-2" style={{ top: `${(1 - t / 100) * 100}%` }}>
            <span className="w-6 text-right text-[10px] tabular-nums text-ink/35">{t}</span>
            <span className="h-px flex-1 border-t border-dashed border-[#E4E0D6]" />
          </div>
        ))}
        <div className="absolute inset-y-0 left-8 right-0 flex items-end gap-3">
          {stats.map(({ d, n, max }) => {
            const lv = riskLevelOf(null, max)
            const h = max === null ? 0 : Math.max(4, (max / 100) * HEIGHT)
            return (
              <div key={dayKeyOf(d)} className="flex h-full flex-1 flex-col items-center justify-end" title={`${d.getMonth() + 1}/${d.getDate()} · ${n} 次${max !== null ? ` · 最高风险 ${Math.round(max)}` : ''}`}>
                {max !== null && <span className="mb-1 text-[12px] tabular-nums text-ink/70">{Math.round(max)}</span>}
                <span className={clsx('w-full max-w-[40px] rounded-t-sm', max !== null ? (lv ? RISK_DOT[lv] : 'bg-ink/25') : 'bg-[#EAE7DF]')} style={{ height: max !== null ? h : 2 }} />
              </div>
            )
          })}
        </div>
      </div>
      <div className="ml-8 mt-2 flex gap-3">
        {stats.map(({ d, n, secs }, i) => (
          <div key={dayKeyOf(d)} className="flex-1 text-center">
            <p className="text-[12px] text-ink/70">{i === 6 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`}</p>
            <p className="text-[11px] tabular-nums text-ink/40">{n ? `${n} 次 · ${clock(secs)}` : '—'}</p>
          </div>
        ))}
      </div>
    </Section>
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
  // the stage shows the running session, else the newest one that has a risk score, else the newest
  const scored = sessions.find((x) => typeof x.latestRiskScore === 'number')
  const target = running ?? scored ?? sessions.find((x) => x.sessionId === latestId) ?? sessions[0] ?? null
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

  const dayStart = (() => {
    const n = new Date()
    return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
  })()
  const todaySeconds = sessions
    .filter((x) => Date.parse(x.startTime || x.createdAt || '') >= dayStart)
    .reduce((acc, x) => acc + (x.durationSeconds ?? 0), 0)
  const ready = settled(summary) && settled(recent) && (!targetId || settled(analysis))

  return (
    <>
      {summary.error && !s && (
        <div className="mb-10">
          <ErrorState message={summary.error.message} onRetry={summary.reload} />
        </div>
      )}

      <div className="space-y-16">
        <Stage
          session={target}
          features={features}
          quality={sqi}
          riskScore={riskScore}
          riskLevel={riskLevel}
          fatigue={fatigue}
          stage={aiNow?.stage ?? null}
          modelVersion={aiNow?.modelVersion ?? s?.productionModel ?? null}
          live={isLive}
          ready={ready}
          todaySessions={s ? s.todaySessions ?? 0 : null}
          todaySeconds={todaySeconds}
          onlineDevices={s ? s.onlineDevices ?? 0 : null}
          deviceCount={deviceList.length}
        />

        <WeekRisk sessions={sessions} />

        <div className="grid gap-12 md:grid-cols-[1fr_260px]">
          <RecentSessions sessions={sessions.slice(0, 6)} />
          <TodoList items={todos} ready={settled(summary) && settled(devices)} />
        </div>

        <Section title="活动" meta="按一天 24 小时排列">
          <TodayTimeline sessions={sessions} />
        </Section>
      </div>
    </>
  )
}
