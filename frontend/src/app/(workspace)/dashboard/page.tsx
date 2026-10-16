// =============================================================================
// Overview (/dashboard). Data lives here; the look is split into:
//   • OverviewHero     (components/site) — the landing-page gradient band: risk score, body figure, callouts
//   • OverviewCenters  (components/site) — today's four counters in the Functional-Centers idiom (GeoIcon)
//   • OverviewSections (components/workspace/overview) — 7-day risk, recent sessions, to-do, activity strip
// =============================================================================
'use client'

import { api, asList } from '@/lib/api'
import type { Baseline, Device, FatigueStage, SessionDetail } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { ErrorState, riskLevelOf } from '@/components/workspace/ui'
import { clock } from '@/components/workspace/context'
import OverviewHero from '@/components/site/OverviewHero'
import OverviewCenters, { type CenterItem } from '@/components/site/OverviewCenters'
import OverviewGuide, { GUIDE_STEPS } from '@/components/site/OverviewGuide'
import { OverviewSection, RecentSessions, TodayTimeline, TodoList, WeekRisk, type Todo } from '@/components/workspace/overview/OverviewSections'

const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null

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
  // the hero shows the running session, else the newest one that has a risk score, else the newest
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

  const centers: CenterItem[] = [
    { icon: 'sessions', id: '01', eyebrow: 'sessions today', label: '今日监测', value: s ? String(s.todaySessions ?? 0) : '—', unit: s ? '次' : undefined, href: '/history' },
    { icon: 'duration', id: '02', eyebrow: 'time monitored', label: '累计时长', value: settled(recent) ? clock(todaySeconds) : '—', href: '/history' },
    {
      icon: 'devices',
      id: '03',
      eyebrow: 'devices online',
      label: '设备在线',
      value: s ? `${s.onlineDevices ?? 0} / ${deviceList.length}` : '—',
      unit: s ? '台' : undefined,
      href: '/devices'
    },
    { icon: 'alerts', id: '04', eyebrow: 'high-risk alerts', label: '高风险提醒', value: s ? String(s.todayHighRiskEvents ?? 0) : '—', unit: s ? '次' : undefined, href: '/history' }
  ]

  const hasBaseline = Boolean(baseline.data && (baseline.data as Baseline).baselineId)
  const guideDone = [
    sessions.length > 0, // worn at least once -> a session exists
    deviceList.length > 0,
    sessions.length > 0,
    sessions.some((x) => typeof x.latestRiskScore === 'number'),
    hasBaseline
  ]
  const guideSteps = GUIDE_STEPS.map((g, i) => ({ ...g, done: guideDone[i] }))

  return (
    <>
      {summary.error && !s && (
        <div className="mb-10">
          <ErrorState message={summary.error.message} onRetry={summary.reload} />
        </div>
      )}

      <div className="space-y-16">
        <OverviewHero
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

        <OverviewCenters eyebrow="today at a glance" title="今日概览" items={centers} />

        <WeekRisk sessions={sessions} />

        <div className="grid gap-12 md:grid-cols-[1fr_260px]">
          <RecentSessions sessions={sessions.slice(0, 6)} />
          <TodoList items={todos} ready={settled(summary) && settled(devices)} />
        </div>

        <OverviewSection id="08" eyebrow="activity" title="活动" meta="按一天 24 小时排列">
          <TodayTimeline sessions={sessions} />
        </OverviewSection>

        <OverviewGuide id="guide" steps={guideSteps} />
      </div>
    </>
  )
}
