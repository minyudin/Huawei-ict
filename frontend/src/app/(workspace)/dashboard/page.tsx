'use client'
// =============================================================================
// Home (/dashboard) — no session selected. No cards: greeting and today's summary, a quick-action bar (the only
// bordered element, like a chat composer), today's timeline, four figures and the latest session, laid directly
// on the surface. Reports readiness to the sign-in transition.
// =============================================================================
import Link from 'next/link'
import clsx from 'clsx'
import { Plus } from 'lucide-react'
import { api, asList } from '@/lib/api'
import type { DashboardSummary, SessionDetail } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { pct } from '@/lib/format'
import {
  ArrowLink,
  Bar,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
  RISK_DOT,
  RiskText,
  Section,
  Stat,
  Stats,
  StatusText,
  riskLevelOf
} from '@/components/workspace/ui'
import { QUICK_STEPS, greeting, protocolLabel, sessionHref, shortId, timeOf, useWorkspace } from '@/components/workspace/context'

const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null

function TodayTimeline({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const today = sessions.filter((s) => Date.parse(s.startTime || s.createdAt || '') >= dayStart)
  const pos = (ms: number) => Math.max(0, Math.min(100, ((ms - dayStart) / 86400000) * 100))

  return (
    <Section title="今天" meta={today.length ? `${today.length} 次监测` : '还没有监测'}>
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
              title={`${protocolLabel(s.protocol)} ${shortId(s.sessionId)} · ${timeOf(start)}${typeof s.latestRiskScore === 'number' ? ` · 风险 ${Math.round(s.latestRiskScore)}` : ''}`}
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
        {['0', '3', '6', '9', '12', '15', '18', '21', '24'].map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
    </Section>
  )
}

function LatestSession({ s }: { s: NonNullable<DashboardSummary['latestSession']> }) {
  const risk = s.riskScore
  return (
    <Section title="最新会话" meta={shortId(s.sessionId)} actions={<ArrowLink href={sessionHref(s)}>打开</ArrowLink>}>
      <div className="grid gap-8 md:grid-cols-[200px_1fr] md:items-end">
        <div>
          <p className="text-[56px] leading-none tabular-nums text-ink">{typeof risk === 'number' ? Math.round(risk) : '—'}</p>
          <div className="mt-3 flex items-center gap-4 text-[13px]">
            <StatusText status={s.status} />
            <RiskText level={s.riskLevel} score={null} />
          </div>
        </div>
        <div className="space-y-5 pb-1">
          <div>
            <div className="mb-2 flex justify-between text-[13px]">
              <span className="text-ink/55">风险评分</span>
              <span className="tabular-nums text-ink/80">{typeof risk === 'number' ? `${Math.round(risk)} / 100` : '—'}</span>
            </div>
            <Bar value={risk} ticks={[30, 60]} tone="risk" />
          </div>
          <div>
            <div className="mb-2 flex justify-between text-[13px]">
              <span className="text-ink/55">疲劳概率</span>
              <span className="tabular-nums text-ink/80">{pct(s.fatigueProbability)}</span>
            </div>
            <Bar value={typeof s.fatigueProbability === 'number' ? s.fatigueProbability * 100 : null} />
          </div>
        </div>
      </div>
    </Section>
  )
}

export default function HomePage() {
  const { user } = useAuth()
  const { startQuick, quickStep, quickError, sessionsVersion } = useWorkspace()
  const summary = useApi(() => api.dashboard.summary(), [], { interval: 10000, keepPrevious: true })
  const recent = useApi(
    () => api.sessions.list({ page: 1, pageSize: 30, userId: user?.role === 'USER' ? user.userId : undefined }),
    [user?.userId, sessionsVersion],
    { interval: 15000, keepPrevious: true }
  )
  useRouteReady(settled(summary) && settled(recent))

  const s = summary.data
  const busy = quickStep >= 0
  const name = user?.nickname || user?.username || ''

  return (
    <>
      <PageHeading
        title={`${greeting()}，${name}`}
        subtitle={s ? `今天 ${s.todaySessions ?? 0} 次监测 · ${s.todayHighRiskEvents ?? 0} 次高风险提醒` : undefined}
      />

      {/* quick-action bar */}
      <div data-reveal className="rounded-2xl border border-[#E2DED4] bg-white p-2 transition-colors hover:border-ink/25">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <button
            type="button"
            onClick={() => void startQuick()}
            disabled={busy}
            className="group flex flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left disabled:cursor-wait"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal text-white transition-colors group-hover:bg-[#3E9E96]">
              <Plus className="h-4 w-4" />
            </span>
            <span className="text-[15px] text-ink">{busy ? `${QUICK_STEPS[quickStep]}…` : '开始一次仿真监测'}</span>
            <span className="hidden text-[13px] text-ink/40 sm:inline">12 通道 · 久坐协议 · 20 倍速</span>
          </button>
          <div className="flex flex-wrap gap-1.5 px-2 pb-1 md:px-1 md:pb-0">
            <ButtonLink href="/history" variant="ghost" size="sm">会话记录</ButtonLink>
          </div>
        </div>
      </div>
      {busy && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-2 text-[12px]">
          {QUICK_STEPS.map((t, i) => (
            <span key={t} className={clsx(i < quickStep ? 'text-teal' : i === quickStep ? 'text-ink' : 'text-ink/30')}>
              {t}
            </span>
          ))}
        </div>
      )}
      {quickError && (
        <div className="mt-3 px-2">
          <ErrorState message={`启动失败：${quickError}`} onRetry={() => void startQuick()} />
        </div>
      )}

      <div className="mt-14 space-y-14">
        <TodayTimeline sessions={asList<SessionDetail>(recent.data)} />

        {summary.error && !s && <ErrorState message={summary.error.message} onRetry={summary.reload} />}
        {summary.loading && !s && <LoadingState />}

        {s && (
          <Stats>
            <Stat label="进行中" value={s.runningSessions ?? 0} tone={s.runningSessions ? 'live' : 'default'} />
            <Stat label="今日监测" value={s.todaySessions ?? 0} unit="次" />
            <Stat label="今日高风险" value={s.todayHighRiskEvents ?? 0} unit="次" tone={s.todayHighRiskEvents ? 'alert' : 'default'} />
            <Stat label="在线设备" value={s.onlineDevices ?? 0} unit="台" />
          </Stats>
        )}

        {s &&
          (s.latestSession ? (
            <LatestSession s={s.latestSession} />
          ) : (
            <Section title="最新会话">
              <EmptyState
                title="还没有监测会话"
                hint="开始一次仿真监测，12 通道贴片的数据会实时流入工作台。"
                action={<Button onClick={() => void startQuick()}>开始监测</Button>}
              />
            </Section>
          ))}
      </div>
    </>
  )
}
