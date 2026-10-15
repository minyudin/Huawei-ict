'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { EChartsOption } from 'echarts'
import { Activity, BrainCircuit, CirclePause, CirclePlay, Cpu, FlagTriangleRight, Gauge as GaugeIcon, Play, Square, Timer, Waves } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Disclaimer, Dot, NeedSession, PageHeader, RiskBadge, Spinner, Stat, StatusBadge } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import Gauge from '@/components/charts/Gauge'
import WaveformChart from '@/components/charts/WaveformChart'
import MultiChannelWaveform from '@/components/charts/MultiChannelWaveform'
import ElectrodeGrid from '@/components/ElectrodeGrid'
import { axis, base, C } from '@/components/charts/theme'
import { isPatchLayout, orderChannels, splitBySide } from '@/lib/channels'
import { LABEL_TEXT, QUALITY_TEXT, duration, fmt, isNum, pct, qualityColor, riskColor, riskLevelOf } from '@/lib/format'
import type { FeatureSet } from '@/lib/types'

const SCALES = [1, 5, 20, 50]

export default function MonitorPage() {
  const { sessionId, session, refreshSession } = useCurrentSession()
  const live = useLive()
  const { error: toastErr, success } = useToast()
  const running = session?.status === 'RUNNING'
  const realtime = useApi(() => (sessionId ? api.sessions.realtime(sessionId) : null), [sessionId], { interval: running ? 2000 : 8000 })
  const latestAnalysis = useApi(() => (sessionId ? api.sessions.analysisLatest(sessionId) : null), [sessionId], { interval: running ? 3000 : 0 })
  const sqiLatest = useApi(() => (sessionId ? api.sessions.signalQualityLatest(sessionId) : null), [sessionId], { interval: running ? 5000 : 0 })
  const [scale, setScale] = useState(20)
  const [simRunning, setSimRunning] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const wave = useMemo(() => live.getWaveform(), [live.waveVersion]) // eslint-disable-line react-hooks/exhaustive-deps
  const waveKeys = Object.keys(wave.channels).join(',')
  const channelList = useMemo(
    () => orderChannels([...((session?.channels as string[] | undefined) || []), ...(waveKeys ? waveKeys.split(',') : [])]),
    [session?.channels, waveKeys]
  )
  const patch = isPatchLayout(channelList)
  const groups = useMemo(() => splitBySide(channelList), [channelList])

  const rt = realtime.data
  const ai = live.ai
  const prob = ai?.fatigueProbability ?? rt?.fatigueProbability ?? latestAnalysis.data?.fatigueProbability ?? null
  const label = ai?.label ?? rt?.fatigueLabel ?? latestAnalysis.data?.label ?? null
  const confidence = ai?.confidence ?? latestAnalysis.data?.confidence
  const modelVersion = ai?.modelVersion ?? latestAnalysis.data?.modelVersion
  const riskScore = live.risk?.riskScore ?? rt?.riskScore ?? null
  const riskLevel = live.risk?.riskLevel ?? rt?.riskLevel ?? riskLevelOf(riskScore)
  const sqi = live.signalQuality?.sqi ?? rt?.signalQuality ?? sqiLatest.data?.sqi ?? null
  const contact = live.signalQuality?.contact ?? sqiLatest.data?.contact
  const f: FeatureSet = { ...(latestAnalysis.data?.features || {}), ...(rt?.features || {}), ...(live.features || {}) }

  const act = async (key: string, fn: () => Promise<unknown>, okText: string) => {
    setBusy(key)
    try {
      await fn()
      success(okText)
      await refreshSession()
      void realtime.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const trendOption = useMemo<EChartsOption>(() => {
    const p = live.aiHistory.map((a) => [a.t, +(a.fatigueProbability * 100).toFixed(1)])
    const r = live.riskHistory.map((a) => [a.t, a.riskScore])
    return base({
      grid: { left: 40, right: 16, top: 30, bottom: 26 },
      legend: { data: ['疲劳概率 %', 'Risk Score'] },
      xAxis: axis(undefined, { type: 'time', splitLine: { show: false } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
      series: [
        { name: '疲劳概率 %', type: 'line', data: p, showSymbol: false, smooth: true, lineStyle: { width: 2, color: C.teal }, areaStyle: { color: C.teal + '18' } },
        { name: 'Risk Score', type: 'line', data: r, showSymbol: false, smooth: true, lineStyle: { width: 2, color: C.warn } }
      ]
    })
  }, [live.aiHistory, live.riskHistory])

  if (!sessionId) return <NeedSession />

  const status = session?.status
  const isSim = session?.sourceType ? session.sourceType === 'SIMULATION' : true
  const wsOk = live.state === 'open'
  const simActive = simRunning ?? session?.simulationRunning ?? (running && isSim && live.frameRate > 0)

  return (
    <div>
      <PageHeader
        code="01 · REAL-TIME MONITOR"
        title="实时监测中心"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            Session <span className="num text-white">#{sessionId}</span>
            <StatusBadge status={status} />
            {session?.sourceType && <Badge color="#6aa9ff">{session.sourceType}</Badge>}
            <span className="flex items-center gap-1.5 text-xs">
              <Dot color={wsOk ? '#a6db50' : '#f5b841'} pulse={wsOk} /> WS {live.state}
              {wsOk && <span className="num text-dim">· {live.frameRate.toFixed(1)} frame/s</span>}
            </span>
          </span>
        }
        actions={
          <>
            {status === 'CREATED' && (
              <button className="btn btn-primary" disabled={!!busy} onClick={() => act('start', () => api.sessions.start(sessionId), 'Session 已启动')}>
                {busy === 'start' ? <Spinner /> : <Play className="h-4 w-4" />}开始
              </button>
            )}
            {status === 'RUNNING' && (
              <button className="btn" disabled={!!busy} onClick={() => act('pause', () => api.sessions.pause(sessionId), '已暂停')}>
                {busy === 'pause' ? <Spinner /> : <CirclePause className="h-4 w-4" />}暂停
              </button>
            )}
            {status === 'PAUSED' && (
              <button className="btn btn-primary" disabled={!!busy} onClick={() => act('resume', () => api.sessions.resume(sessionId), '已恢复')}>
                {busy === 'resume' ? <Spinner /> : <CirclePlay className="h-4 w-4" />}恢复
              </button>
            )}
            {(status === 'RUNNING' || status === 'PAUSED') && (
              <button
                className="btn btn-danger"
                disabled={!!busy}
                onClick={() => {
                  if (window.confirm('确定结束本次监测？结束后将生成 Session Summary。')) {
                    void act('finish', async () => {
                      if (simActive) await api.sessions.stopSimulation(sessionId).catch(() => undefined)
                      setSimRunning(false)
                      return api.sessions.finish(sessionId)
                    }, '监测已结束，报告已生成')
                  }
                }}
              >
                {busy === 'finish' ? <Spinner /> : <FlagTriangleRight className="h-4 w-4" />}结束
              </button>
            )}
            {status === 'FINISHED' && (
              <Link href={`/history/${sessionId}`} className="btn btn-primary">查看报告</Link>
            )}
          </>
        }
      />

      {/* Simulation control strip */}
      {isSim && (status === 'RUNNING' || status === 'PAUSED' || status === 'CREATED') && (
        <div className="card mb-5 flex flex-wrap items-center gap-3 px-5 py-3">
          <Cpu className="h-4 w-4 text-teal" />
          <span className="text-sm text-white">虚拟设备（仿真数据源）</span>
          <span className="text-xs text-dim">profile PROLONGED_SITTING · seed 42</span>
          <span className="ml-auto flex items-center gap-1 text-xs text-dim">
            timeScale
            {SCALES.map((s) => (
              <button key={s} className={`chip num ${scale === s ? 'chip-on' : ''}`} onClick={() => setScale(s)}>
                {s}×
              </button>
            ))}
          </span>
          {simActive ? (
            <button
              className="btn btn-sm btn-danger"
              disabled={!!busy}
              onClick={() =>
                act('sim', async () => {
                  await api.sessions.stopSimulation(sessionId)
                  setSimRunning(false)
                }, '仿真已停止')
              }
            >
              {busy === 'sim' ? <Spinner className="h-3 w-3" /> : <Square className="h-3 w-3" />}停止仿真
            </button>
          ) : (
            <button
              className="btn btn-sm btn-teal"
              disabled={!!busy || status !== 'RUNNING'}
              title={status !== 'RUNNING' ? '需先启动 Session' : ''}
              onClick={() =>
                act('sim', async () => {
                  const r = await api.sessions.startSimulation(sessionId, {
                    profile: 'PROLONGED_SITTING',
                    timeScale: scale,
                    startSecond: Math.round(rt?.elapsedSeconds ?? 0),
                    seed: 42
                  })
                  setSimRunning(r?.running ?? true)
                }, `仿真已启动 · ${scale}×`)
              }
            >
              {busy === 'sim' ? <Spinner className="h-3 w-3" /> : <Play className="h-3 w-3" />}启动仿真
            </button>
          )}
          {simActive && (
            <button
              className="btn btn-sm"
              disabled={!!busy}
              title="以新的 timeScale 重新启动仿真"
              onClick={() =>
                act('sim', async () => {
                  await api.sessions.stopSimulation(sessionId).catch(() => undefined)
                  const r = await api.sessions.startSimulation(sessionId, {
                    profile: 'PROLONGED_SITTING',
                    timeScale: scale,
                    startSecond: Math.round(rt?.elapsedSeconds ?? 0),
                    seed: 42
                  })
                  setSimRunning(r?.running ?? true)
                }, `已切换为 ${scale}×`)
              }
            >
              应用倍速
            </button>
          )}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {patch ? (
            <>
              {[
                { key: 'L', title: `左侧电极组 · ${rangeText(groups.left)}`, list: groups.left, color: C.lime, iconClass: 'text-lime' },
                { key: 'R', title: `右侧电极组 · ${rangeText(groups.right)}`, list: groups.right, color: C.teal, iconClass: 'text-teal' }
              ].map((g, i) => (
                <Card
                  key={g.key}
                  title={g.title}
                  icon={<Waves className={`h-4 w-4 ${g.iconClass}`} />}
                  actions={i === 0 ? <span className="num text-[11px] text-dim">FES 12 电极贴片 · 近 10 s · ≤250 Hz 显示 · 通路 A 20–500 Hz</span> : undefined}
                  bodyClass="!p-2"
                >
                  {g.list.some((ch) => wave.channels[ch]?.length) ? (
                    <MultiChannelWaveform data={wave.channels} channels={g.list} color={g.color} />
                  ) : (
                    <WaitingWave wsState={live.state} status={status} />
                  )}
                </Card>
              ))}
              <Card title="电极状态 · 12 通道" icon={<Cpu className="h-4 w-4" />} actions={<Link href="/signal-quality" className="text-[11px] text-dim hover:text-white">信号质量中心 →</Link>}>
                <ElectrodeGrid channels={channelList} quality={live.signalQuality?.perChannel ?? sqiLatest.data?.perChannel} features={live.channelFeatures} />
              </Card>
            </>
          ) : (
            <>
              <Card
                title="左侧腰肌 LEFT · sEMG"
                icon={<Waves className="h-4 w-4 text-lime" />}
                actions={<span className="num text-[11px] text-dim">双通道兼容模式 · 近 10 s · ≤250 Hz 显示</span>}
                bodyClass="!p-2"
              >
                {wave.channels.LEFT?.length ? (
                  <WaveformChart data={wave.channels.LEFT} name="LEFT" color={C.lime} />
                ) : (
                  <WaitingWave wsState={live.state} status={status} />
                )}
              </Card>
              <Card title="右侧腰肌 RIGHT · sEMG" icon={<Waves className="h-4 w-4 text-teal" />} bodyClass="!p-2">
                {wave.channels.RIGHT?.length ? (
                  <WaveformChart data={wave.channels.RIGHT} name="RIGHT" color={C.teal} />
                ) : (
                  <WaitingWave wsState={live.state} status={status} />
                )}
              </Card>
            </>
          )}
        </div>

        <div className="space-y-5">
          <Card title="CNN 疲劳识别" icon={<BrainCircuit className="h-4 w-4" />} bodyClass="!pb-4 !pt-2">
            <Gauge
              value={prob}
              max={1}
              unit="%"
              label="Fatigue Probability"
              color={isNum(prob) && prob >= 0.5 ? C.danger : C.teal}
              height={180}
            />
            <div className="-mt-2 grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-xl border border-line py-2">
                <div className="text-dim">Normal</div>
                <div className="num text-base text-teal">{isNum(prob) ? pct(1 - prob) : '—'}</div>
              </div>
              <div className="rounded-xl border border-line py-2">
                <div className="text-dim">Fatigue</div>
                <div className="num text-base text-danger">{pct(prob)}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-dim">
              <span>{label ? LABEL_TEXT[label] || label : '等待推理…'}</span>
              <span className="num">conf {pct(confidence)} · {modelVersion || '—'}</span>
            </div>
          </Card>

          <Card title="风险评分 Risk Score" icon={<GaugeIcon className="h-4 w-4" />}>
            <div className="flex items-end justify-between">
              <div className="num text-4xl font-light" style={{ color: riskColor(riskLevel, riskScore) }}>
                {isNum(riskScore) ? Math.round(riskScore) : '—'}
              </div>
              <RiskBadge level={riskLevel} />
            </div>
            <div className="relative mt-3">
              <div className="flex h-2 overflow-hidden rounded-full">
                <div className="w-[30%] bg-lime/25" />
                <div className="w-[30%] bg-warn/25" />
                <div className="w-[40%] bg-danger/25" />
              </div>
              {isNum(riskScore) && (
                <div
                  className="absolute -top-1 h-4 w-1 rounded-full bg-white shadow-[0_0_10px_#fff] transition-all duration-500"
                  style={{ left: `calc(${Math.min(100, Math.max(0, riskScore))}% - 2px)` }}
                />
              )}
              <div className="num mt-1 flex justify-between text-[10px] text-dim">
                <span>0</span><span>30</span><span>60</span><span>100</span>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-4">
            <div className="card px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.14em] text-dim">SQI 信号质量</div>
              <div className="num mt-1 text-2xl font-light" style={{ color: qualityColor(null, sqi) }}>
                {isNum(sqi) ? Math.round(sqi) : '—'}
              </div>
              <Link href="/signal-quality" className="text-[11px] text-dim hover:text-white">
                接触 {contact ? QUALITY_TEXT[contact] || contact : '—'} →
              </Link>
              {isNum(sqi) && sqi < 40 && <div className="mt-1 text-[11px] text-danger">低可信窗口，不计入风险</div>}
            </div>
            <div className="card px-4 py-3">
              <div className="flex items-center gap-1 text-[11px] uppercase tracking-[0.14em] text-dim">
                <Timer className="h-3 w-3" />虚拟时长
              </div>
              <div className="num mt-1 text-2xl font-light text-white">{duration(live.ai?.elapsedSecond ?? rt?.elapsedSeconds)}</div>
              <div className="text-[11px] text-dim">{isNum(rt?.elapsedSeconds) ? `${(rt!.elapsedSeconds / 60).toFixed(1)} min 久坐` : 'elapsedSeconds'}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={patch ? 'RMS · 左侧组' : 'RMS · LEFT'} value={fmt(f.rmsLeft ?? f.rms, 3)} unit="mV" />
        <Stat label={patch ? 'RMS · 右侧组' : 'RMS · RIGHT'} value={fmt(f.rmsRight ?? f.rms, 3)} unit="mV" />
        <Stat label="MDF · L / R" value={<span>{fmt(f.mdfLeft ?? f.mdf, 1)}<span className="text-dim"> / </span>{fmt(f.mdfRight ?? f.mdf, 1)}</span>} unit="Hz" />
        <Stat label="Peak Count" value={isNum(f.peakCount) ? f.peakCount : '—'} hint="多峰事件计数" />
        <Stat label="Multi-Peak Ratio" value={pct(f.multiPeakRatio)} color={isNum(f.multiPeakRatio) && f.multiPeakRatio > 0.15 ? '#f5b841' : undefined} hint="论文疲劳占比 ≈15%" />
        <Stat label="Symmetry Index" value={fmt(f.symmetryIndex, 2)} hint="左右对称性 (1=完全对称)" />
      </div>

      <Card title="本次连接内的疲劳概率 / 风险趋势" icon={<Activity className="h-4 w-4" />} className="mt-5" actions={<span className="text-[11px] text-dim">来自 WebSocket AI_RESULT / RISK_UPDATE</span>}>
        {live.aiHistory.length || live.riskHistory.length ? (
          <EChart option={trendOption} height={220} />
        ) : (
          <div className="py-8 text-center text-sm text-dim">等待 AI_RESULT 推送（窗口 2 s，步长 1 s）…</div>
        )}
      </Card>
      <Disclaimer className="mt-4" />
    </div>
  )
}

function rangeText(list: string[]): string {
  if (!list.length) return '—'
  return list.length === 1 ? list[0] : `${list[0]}–${list[list.length - 1]}`
}

function WaitingWave({ wsState, status }: { wsState: string; status?: string }) {
  return (
    <div className="flex h-[180px] flex-col items-center justify-center gap-2 text-sm text-dim">
      <div className="relative h-px w-2/3 overflow-hidden bg-white/10">
        <div className="absolute inset-y-0 w-1/3 animate-scan bg-gradient-to-r from-transparent via-lime to-transparent" />
      </div>
      {wsState !== 'open'
        ? `WebSocket ${wsState}…（ws /session/{id}）`
        : status === 'RUNNING'
          ? '等待 EMG_FRAME…'
          : `Session 当前状态 ${status ?? '—'}，开始后显示实时波形`}
    </div>
  )
}
