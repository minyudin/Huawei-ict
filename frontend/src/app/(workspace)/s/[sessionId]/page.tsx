'use client'
// =============================================================================
// Session · 实时 (/s/[sessionId]) — four readings, the 12-channel EMG (waveform + electrode quality line), risk
// evolution and the session's alerts and interventions. Header, controls and view tabs come from the session
// layout; the assistant column follows this session by itself.
// =============================================================================
import { api, asList } from '@/lib/api'
import type { FatigueStage, RiskTimelinePoint } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { pct } from '@/lib/format'
import { LoadingState, RiskText, Section, Stat, Stats, riskLevelOf } from '@/components/workspace/ui'
import LiveWaveform from '@/components/workspace/LiveWaveform'
import RiskChart, { type RiskPoint } from '@/components/workspace/RiskChart'
import ElectrodeStrip from '@/components/workspace/ElectrodeStrip'
import SessionEvents from '@/components/workspace/SessionEvents'
import PatchMap from '@/components/workspace/PatchMap'
import SignalChecks from '@/components/workspace/SignalChecks'
import { useState } from 'react'
import type { ChannelType } from '@/lib/types'

const STAGE: Partial<Record<FatigueStage, { label: string; n: number }>> = {
  NORMAL: { label: '非疲劳期', n: 1 },
  STABLE: { label: '非疲劳期', n: 1 },
  MILD_FATIGUE: { label: '疲劳累积期', n: 2 },
  FATIGUE_ACCUMULATION: { label: '疲劳累积期', n: 2 },
  HIGH_RISK: { label: '过度疲劳期', n: 3 }
}

export default function SessionLivePage({ params }: { params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, session: current } = useCurrentSession()
  const liveAll = useLive()
  const [activeCh, setActiveCh] = useState<ChannelType | null>(null)

  const mine = sessionId === id
  const session = mine && current?.sessionId === id ? current : null
  const live = mine ? liveAll : null
  const running = session?.status === 'RUNNING'

  const timeline = useApi(() => api.sessions.riskTimeline(id), [id], { interval: running ? 0 : 30000, keepPrevious: true })
  const base = asList<RiskTimelinePoint>(timeline.data)
    .map((p) => ({ t: p.timestamp, y: p.riskScore }))
    .filter((p) => typeof p.y === 'number')
  const lastT = base.length ? base[base.length - 1].t : 0
  const extra = (live?.riskHistory ?? []).filter((r) => r.t > lastT).map((r) => ({ t: r.t, y: r.riskScore }))
  const riskPoints: RiskPoint[] = [...base, ...extra].slice(-240).map((p, i) => ({ x: i, y: p.y }))

  const riskScore = live?.risk?.riskScore ?? session?.latestRiskScore ?? null
  const riskLevel = riskLevelOf(live?.risk?.riskLevel ?? null, riskScore)
  const fatigue = live?.ai?.fatigueProbability ?? session?.latestFatigueProbability ?? null
  const stage = (live?.ai?.stage && STAGE[live.ai.stage]) || null
  const sqi = live?.signalQuality ?? null
  const liveAlerts = (live?.alerts ?? []).filter((a) => a.sessionId === id)

  if (!session) return <LoadingState text="正在打开会话…" />

  return (
    <div className="space-y-14">
      <Stats>
        <Stat
          label="风险评分"
          value={typeof riskScore === 'number' ? Math.round(riskScore) : '—'}
          tone={riskLevel === 'HIGH' ? 'alert' : 'default'}
          foot={<RiskText level={riskLevel} score={null} />}
        />
        <Stat label="疲劳概率" value={pct(fatigue, 0)} foot={live?.ai?.modelVersion ?? '模型输出'} />
        <Stat label="疲劳阶段" value={stage ? stage.label : '—'} foot={stage ? `第 ${stage.n} / 3 阶段` : '等待分析'} />
        <Stat label="信号质量" value={typeof sqi?.sqi === 'number' ? Math.round(sqi.sqi) : '—'} foot="SQI" />
      </Stats>

      <Section title="肌电信号" meta={live?.state === 'open' ? `实时 · ${live.frameRate || 0} 帧/秒` : running ? '连接中…' : '未在采集'}>
        {live ? <LiveWaveform getWaveform={live.getWaveform} height={380} /> : <LoadingState />}
        <div className="mt-5">
          <ElectrodeStrip quality={sqi} active={activeCh} onActive={setActiveCh} />
        </div>
      </Section>

      <Section title="信号质量" meta={sqi?.level ? `SQI ${Math.round(sqi.sqi)} · ${sqi.level === 'GOOD' ? '良好' : sqi.level === 'FAIR' ? '一般' : '较差'}` : undefined}>
        <div className="grid items-start gap-10 md:grid-cols-[minmax(0,300px)_1fr]">
          <PatchMap quality={sqi} active={activeCh} onActive={setActiveCh} />
          <SignalChecks quality={sqi} />
        </div>
      </Section>

      <Section title="风险演化" meta={riskPoints.length ? `${riskPoints.length} 个分析窗口` : undefined}>
        <RiskChart points={riskPoints} />
      </Section>

      <Section title="提醒与干预">
        <SessionEvents sessionId={id} liveAlerts={liveAlerts} />
      </Section>
    </div>
  )
}
