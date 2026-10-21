'use client'
// =============================================================================
// Session · 实时 (/s/[sessionId]) — four readings, the 12-channel EMG (waveform + electrode quality line), risk
// evolution and the session's alerts and interventions. Header, controls and view tabs come from the session
// layout; the assistant column follows this session by itself.
// A finished session shows its closing state instead of "waiting for signal": the last seconds of stored EMG,
// the final stage / SQI / risk from the REST snapshots, and a link to the replay.
// =============================================================================
import { api, asList } from '@/lib/api'
import type { FatigueStage, FatigueTimeline, RiskTimelinePoint } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { pct } from '@/lib/format'
import { ButtonLink, LoadingState, RiskText, Section, SkeletonChart, SkeletonList, SkeletonStats, Stat, Stats, riskLevelOf } from '@/components/workspace/ui'
import LiveWaveform from '@/components/workspace/LiveWaveform'
import RiskChart, { type RiskPoint } from '@/components/workspace/RiskChart'
import ElectrodeStrip from '@/components/workspace/ElectrodeStrip'
import SessionEvents from '@/components/workspace/SessionEvents'
import PatchMap from '@/components/workspace/PatchMap'
import SignalChecks from '@/components/workspace/SignalChecks'
import { useCallback, useMemo, useState } from 'react'
import type { ChannelType } from '@/lib/types'
import type { WaveSeries } from '@/hooks/useSessionSocket'

const STAGE: Partial<Record<FatigueStage, { label: string; n: number }>> = {
  NORMAL: { label: '非疲劳期', n: 1 },
  STABLE: { label: '非疲劳期', n: 1 },
  MILD_FATIGUE: { label: '疲劳累积期', n: 2 },
  FATIGUE_ACCUMULATION: { label: '疲劳累积期', n: 2 },
  HIGH_RISK: { label: '过度疲劳期', n: 3 }
}

/** Seconds of stored EMG shown as the closing snapshot of a finished session. */
const SNAPSHOT_SECONDS = 8
const EMPTY_WAVE: WaveSeries = { rate: 0, channels: {} }

export default function SessionLivePage({ params }: { params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, session: current } = useCurrentSession()
  const liveAll = useLive()
  const [activeCh, setActiveCh] = useState<ChannelType | null>(null)

  const mine = sessionId === id
  const session = mine && current?.sessionId === id ? current : null
  const live = mine ? liveAll : null
  const running = session?.status === 'RUNNING'
  const over = session?.status === 'FINISHED' || session?.status === 'CANCELLED' || session?.status === 'ERROR'

  const timeline = useApi(() => api.sessions.riskTimeline(id), [id], { interval: running ? 0 : 30000, keepPrevious: true })
  const base = asList<RiskTimelinePoint>(timeline.data)
    .map((p) => ({ t: p.timestamp, y: p.riskScore }))
    .filter((p) => typeof p.y === 'number')
  const lastT = base.length ? base[base.length - 1].t : 0
  const extra = (live?.riskHistory ?? []).filter((r) => r.t > lastT).map((r) => ({ t: r.t, y: r.riskScore }))
  const forecast = useApi(() => (running ? api.sessions.riskForecast(id) : null), [id, running], { interval: running ? 15000 : undefined, keepPrevious: true })
  const fc = forecast.data?.available ? forecast.data : null
  const riskPoints: RiskPoint[] = [...base, ...extra].slice(-240).map((p, i) => ({ x: i, y: p.y }))

  // ---- closing snapshots for a finished session (REST, fetched once)
  const sqLast = useApi(() => (over ? api.sessions.signalQualityLatest(id) : null), [id, over])
  const aiLast = useApi(() => (over ? api.sessions.analysisLatest(id) : null), [id, over])
  const riskLast = useApi(() => (over ? api.sessions.riskLatest(id) : null), [id, over])
  const stages = useApi(() => (over ? api.sessions.fatigueTimeline(id) : null), [id, over])
  const snapshot = useApi(
    () =>
      over
        ? api.sessions.emgMetadata(id).then((m) => {
            const total = Math.max(0, (m.durationSeconds || 0) * 1000)
            const span = Math.min(total, SNAPSHOT_SECONDS * 1000)
            return span > 0 ? api.sessions.emgSegment(id, Math.max(0, total - span), span, 4) : null
          })
        : null,
    [id, over]
  )
  const snapshotWave = useMemo<WaveSeries>(() => {
    const seg = snapshot.data
    if (!seg || !seg.samplingRate) return EMPTY_WAVE
    const rate = seg.samplingRate
    const channels: Record<string, number[][]> = {}
    for (const [c, arr] of Object.entries(seg.channels)) {
      if (!arr || !arr.length) continue
      const n = arr.length
      channels[c] = arr.map((v, i) => [(i - n + 1) / rate, v])
    }
    return { rate, channels }
  }, [snapshot.data])
  const getSnapshot = useCallback(() => snapshotWave, [snapshotWave])

  const lastStagePoint = (() => {
    const pts = (stages.data as FatigueTimeline | null | undefined)?.points
    return pts && pts.length ? pts[pts.length - 1] : null
  })()

  const riskScore = live?.risk?.riskScore ?? (over ? riskLast.data?.riskScore : null) ?? session?.latestRiskScore ?? null
  const riskLevel = riskLevelOf(live?.risk?.riskLevel ?? (over ? riskLast.data?.riskLevel : null) ?? null, riskScore)
  const fatigue = live?.ai?.fatigueProbability ?? (over ? aiLast.data?.fatigueProbability : null) ?? session?.latestFatigueProbability ?? null
  const modelVersion = live?.ai?.modelVersion ?? (over ? aiLast.data?.modelVersion : null) ?? null
  const stageKey = live?.ai?.stage ?? (over ? lastStagePoint?.stage : null) ?? null
  const stage = (stageKey && STAGE[stageKey]) || null
  const sqi = live?.signalQuality ?? (over ? sqLast.data ?? null : null)
  const liveAlerts = (live?.alerts ?? []).filter((a) => a.sessionId === id)

  if (!session)
    return (
      <div className="space-y-14">
        <SkeletonStats />
        <SkeletonChart height={380} />
        <SkeletonList rows={5} title />
      </div>
    )

  const waveMeta = over
    ? snapshot.loading
      ? '读取最后一段信号…'
      : snapshotWave.rate
        ? `已结束 · 最后 ${SNAPSHOT_SECONDS} 秒`
        : '已结束 · 没有保存原始信号'
    : live?.state === 'open'
      ? `实时 · ${live.frameRate || 0} 帧/秒`
      : running
        ? '连接中…'
        : '未在采集'

  return (
    <div className="space-y-14">
      <Stats>
        <Stat
          label={over ? '最终风险评分' : '风险评分'}
          value={typeof riskScore === 'number' ? Math.round(riskScore) : '—'}
          tone={riskLevel === 'HIGH' ? 'alert' : 'default'}
          foot={<RiskText level={riskLevel} score={null} />}
        />
        <Stat label="疲劳概率" value={pct(fatigue, 0)} foot={modelVersion ?? '模型输出'} />
        <Stat label="疲劳阶段" value={stage ? stage.label : '—'} foot={stage ? `第 ${stage.n} / 3 阶段` : over ? '没有分析结果' : '等待分析'} />
        <Stat label="信号质量" value={typeof sqi?.sqi === 'number' ? Math.round(sqi.sqi) : '—'} foot={over ? '结束时 SQI' : 'SQI'} />
      </Stats>

      <Section
        title="肌电信号"
        meta={waveMeta}
        actions={
          over ? (
            <ButtonLink href={`/s/${encodeURIComponent(id)}/replay`} variant="secondary" size="sm">
              查看回放
            </ButtonLink>
          ) : undefined
        }
      >
        {over ? (
          snapshot.loading ? (
            <LoadingState text="读取最后一段信号…" />
          ) : snapshotWave.rate ? (
            <LiveWaveform getWaveform={getSnapshot} height={380} />
          ) : (
            <p className="py-10 text-center text-[13px] text-ink-3">这个会话没有保存原始肌电，无法显示波形。</p>
          )
        ) : live ? (
          <LiveWaveform getWaveform={live.getWaveform} height={380} />
        ) : (
          <LoadingState />
        )}
        <div className="mt-5">
          <ElectrodeStrip quality={sqi} active={activeCh} onActive={setActiveCh} />
        </div>
      </Section>

      <Section title="信号质量" meta={sqi?.level ? `${over ? '结束时 ' : ''}SQI ${Math.round(sqi.sqi)} · ${sqi.level === 'GOOD' ? '良好' : sqi.level === 'FAIR' ? '一般' : '较差'}` : undefined}>
        <div className="grid items-start gap-10 md:grid-cols-[minmax(0,300px)_1fr]">
          <PatchMap quality={sqi} active={activeCh} onActive={setActiveCh} />
          <SignalChecks quality={sqi} />
        </div>
      </Section>

      <Section
        title="风险演化"
        meta={[
          riskPoints.length ? `${riskPoints.length} 个分析窗口` : null,
          fc ? (fc.beyondHorizon ? `盘古预测：${Math.round(fc.horizonMinutes ?? 0)} 分钟内不会进入高风险` : `盘古预测：约 ${Math.max(1, Math.round(fc.minutesToHigh ?? 0))} 分钟后进入高风险（误差约 ${fc.maeMinutes} 分钟）`) : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined}
      >
        <RiskChart points={riskPoints} />
      </Section>

      <Section title="提醒与干预">
        <SessionEvents sessionId={id} liveAlerts={liveAlerts} />
      </Section>
    </div>
  )
}
