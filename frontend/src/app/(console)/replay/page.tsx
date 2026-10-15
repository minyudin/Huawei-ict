'use client'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { EChartsOption } from 'echarts'
import { CirclePause, CirclePlay, FastForward, Film, Play, Square, Waves } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useSessionSocket } from '@/hooks/useSessionSocket'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Disclaimer, Dot, Empty, KV, PageHeader, ProgressBar, RiskBadge, Spinner } from '@/components/ui'
import { SessionSelect } from '@/components/shell/SessionPicker'
import EChart from '@/components/charts/EChart'
import WaveformChart from '@/components/charts/WaveformChart'
import MultiChannelWaveform from '@/components/charts/MultiChannelWaveform'
import { axis, base, C } from '@/components/charts/theme'
import { isPatchLayout, orderChannels, splitBySide } from '@/lib/channels'
import { PAPER_STAGES } from '@/lib/data'
import { dateTime, duration, isNum, pct, riskColor } from '@/lib/format'
import type { Replay } from '@/lib/types'

const SPEEDS = [1, 5, 20, 50]

function ReplayInner() {
  const params = useSearchParams()
  const { success, error: toastErr } = useToast()
  const [sid, setSid] = useState<string | null>(params.get('sessionId'))
  const [speed, setSpeed] = useState(20)
  const [startSecond, setStartSecond] = useState(0)
  const [replay, setReplay] = useState<Replay | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [seekValue, setSeekValue] = useState<number | null>(null)
  const detail = useApi(() => (sid ? api.sessions.get(sid) : null), [sid])
  const live = useSessionSocket(sid, {
    enabled: !!sid,
    onAlert: () => undefined
  })

  useEffect(() => {
    setReplay(null)
    setStartSecond(0)
  }, [sid])

  const frame = live.replay
  const status = frame?.status || replay?.status
  const total = detail.data?.durationSeconds || 0
  const pos = frame?.positionSecond ?? replay?.positionSecond ?? startSecond
  const wave = useMemo(() => live.getWaveform(), [live.waveVersion]) // eslint-disable-line react-hooks/exhaustive-deps
  const waveKeys = Object.keys(wave.channels).join(',')
  const channelList = useMemo(
    () => orderChannels([...((detail.data?.channels as string[] | undefined) || []), ...(waveKeys ? waveKeys.split(',') : [])]),
    [detail.data?.channels, waveKeys]
  )
  const patch = isPatchLayout(channelList)
  const groups = useMemo(() => splitBySide(channelList), [channelList])

  const progressOption = useMemo<EChartsOption>(() => {
    const h = live.replayHistory
    return base({
      grid: { left: 40, right: 16, top: 30, bottom: 30 },
      legend: { data: ['疲劳概率 %', 'Risk Score'] },
      xAxis: axis(undefined, {
        type: 'value',
        min: 0,
        max: total || undefined,
        splitLine: { show: false },
        axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` }
      }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
      series: [
        {
          name: '疲劳概率 %',
          type: 'line',
          showSymbol: false,
          data: h.filter((x) => isNum(x.fatigueProbability)).map((x) => [x.position, +(x.fatigueProbability! * 100).toFixed(1)]),
          lineStyle: { color: C.teal, width: 2 },
          itemStyle: { color: C.teal },
          markArea: {
            silent: true,
            data: PAPER_STAGES.map((p) => [
              { xAxis: p.start, itemStyle: { color: p.color + '12' }, name: p.name.split(' ')[0] },
              { xAxis: Number.isFinite(p.end) ? p.end : total || 4000 }
            ]) as never,
            label: { color: C.dim, fontSize: 10 }
          }
        },
        {
          name: 'Risk Score',
          type: 'line',
          showSymbol: false,
          data: h.filter((x) => isNum(x.riskScore)).map((x) => [x.position, x.riskScore!]),
          lineStyle: { color: C.warn, width: 2 },
          itemStyle: { color: C.warn },
          markLine: { silent: true, symbol: 'none', lineStyle: { color: '#fff', width: 1 }, label: { show: false }, data: [{ xAxis: pos }] }
        }
      ]
    })
  }, [live.replayHistory, total, pos])

  const run = async (key: string, fn: () => Promise<Replay | unknown>, ok?: string) => {
    setBusy(key)
    try {
      const r = await fn()
      if (r && typeof r === 'object') setReplay((prev) => ({ ...(prev || ({} as Replay)), ...(r as Replay) }))
      if (ok) success(ok)
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const start = () =>
    run('start', async () => {
      live.resetBuffers()
      const r = await api.sessions.replay(sid!, { speed, startSecond })
      return r
    }, `回放已开始 · ${speed}×`)

  const changeSpeed = (s: number) => {
    setSpeed(s)
    if (replay) void run('speed', () => api.replays.speed(replay.replayId, s).then((r) => r || { ...replay, speed: s }), `倍速 ${s}×`)
  }

  const seek = (v: number) => {
    setSeekValue(null)
    if (!replay) {
      setStartSecond(v)
      return
    }
    live.resetBuffers()
    void run('seek', () => api.replays.seek(replay.replayId, v), `跳转到 ${duration(v)}`)
  }

  const isRunning = status === 'RUNNING'
  const isPaused = status === 'PAUSED'
  const ended = status === 'STOPPED' || status === 'FINISHED'

  return (
    <div>
      <PageHeader
        code="REPLAY"
        title="实验回放"
        subtitle="把 30–60 分钟的久坐实验压缩到 1–2 分钟：正常 → 多峰增加 → 频谱变化 → CNN 疲劳概率升高 → 风险升高 → 系统预警。"
        actions={<SessionSelect value={sid} onChange={(id) => setSid(id)} statusFilter={['FINISHED']} placeholder="选择已结束的 Session" className="w-[260px]" />}
      />

      {!sid && <Empty text="请选择一个已结束的 Session 进行回放" className="card" />}

      {sid && (
        <>
          <div className="card mb-5 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <Film className="h-4 w-4 text-teal" />
              <span className="num text-white">#{sid}</span>
              {detail.data && <span className="text-xs text-dim">{detail.data.protocol} · {dateTime(detail.data.startTime)} · {duration(total)}</span>}
              {replay && <Badge color={C.sky}>replay #{replay.replayId}</Badge>}
              {status && <Badge color={isRunning ? C.lime : isPaused ? C.warn : C.dim}>{status}</Badge>}
              <span className="flex items-center gap-1.5 text-xs text-dim">
                <Dot color={live.state === 'open' ? C.lime : C.warn} pulse={live.state === 'open'} /> WS {live.state}
              </span>
              <div className="ml-auto flex items-center gap-1 text-xs text-dim">
                <FastForward className="h-3.5 w-3.5" />
                {SPEEDS.map((s) => (
                  <button key={s} className={`chip num ${speed === s ? 'chip-on' : ''}`} onClick={() => changeSpeed(s)} disabled={busy === 'speed'}>
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-4">
              <span className="num w-16 text-right text-sm text-white">{duration(seekValue ?? pos)}</span>
              <input
                type="range"
                className="h-1 flex-1 cursor-pointer accent-[#a6db50]"
                min={0}
                max={Math.max(1, total)}
                step={10}
                value={seekValue ?? pos}
                onChange={(e) => setSeekValue(Number(e.target.value))}
                onMouseUp={(e) => seek(Number((e.target as HTMLInputElement).value))}
                onTouchEnd={(e) => seek(Number((e.target as HTMLInputElement).value))}
                onKeyUp={(e) => seek(Number((e.target as HTMLInputElement).value))}
              />
              <span className="num w-16 text-sm text-dim">{duration(total)}</span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(!replay || ended) && (
                <button className="btn btn-primary" onClick={start} disabled={!!busy}>
                  {busy === 'start' ? <Spinner /> : <Play className="h-4 w-4" />}开始回放（从 {duration(startSecond)}）
                </button>
              )}
              {replay && isRunning && (
                <button className="btn" disabled={!!busy} onClick={() => run('pause', () => api.replays.pause(replay.replayId).then((r) => r || { ...replay, status: 'PAUSED' }))}>
                  <CirclePause className="h-4 w-4" />暂停
                </button>
              )}
              {replay && isPaused && (
                <button className="btn btn-primary" disabled={!!busy} onClick={() => run('resume', () => api.replays.resume(replay.replayId).then((r) => r || { ...replay, status: 'RUNNING' }))}>
                  <CirclePlay className="h-4 w-4" />继续
                </button>
              )}
              {replay && !ended && (
                <button className="btn btn-danger" disabled={!!busy} onClick={() => run('stop', () => api.replays.stop(replay.replayId).then((r) => r || { ...replay, status: 'STOPPED' }), '回放已停止')}>
                  <Square className="h-4 w-4" />停止
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
            <div className="space-y-5">
              {patch ? (
                [
                  { key: 'L', title: '左侧电极组 · 回放波形', list: groups.left, color: C.lime, iconClass: 'text-lime' },
                  { key: 'R', title: '右侧电极组 · 回放波形', list: groups.right, color: C.teal, iconClass: 'text-teal' }
                ].map((g) => (
                  <Card key={g.key} title={`${g.title}（${g.list.length ? `${g.list[0]}–${g.list[g.list.length - 1]}` : '—'}）`} icon={<Waves className={`h-4 w-4 ${g.iconClass}`} />} bodyClass="!p-2">
                    {g.list.some((ch) => wave.channels[ch]?.length) ? (
                      <MultiChannelWaveform data={wave.channels} channels={g.list} color={g.color} rowHeight={36} />
                    ) : (
                      <div className="py-12 text-center text-sm text-dim">等待 REPLAY_FRAME…</div>
                    )}
                  </Card>
                ))
              ) : (
                <>
                  <Card title="LEFT · 回放波形" icon={<Waves className="h-4 w-4 text-lime" />} bodyClass="!p-2">
                    {wave.channels.LEFT?.length ? <WaveformChart data={wave.channels.LEFT} name="LEFT" color={C.lime} height={150} /> : <div className="py-12 text-center text-sm text-dim">等待 REPLAY_FRAME…</div>}
                  </Card>
                  <Card title="RIGHT · 回放波形" icon={<Waves className="h-4 w-4 text-teal" />} bodyClass="!p-2">
                    {wave.channels.RIGHT?.length ? <WaveformChart data={wave.channels.RIGHT} name="RIGHT" color={C.teal} height={150} /> : <div className="py-12 text-center text-sm text-dim">等待 REPLAY_FRAME…</div>}
                  </Card>
                </>
              )}
            </div>
            <Card title="回放进度">
              <div className="text-[11px] uppercase tracking-widest text-dim">疲劳概率</div>
              <div className="num mt-1 text-3xl font-light text-teal">{pct(frame?.fatigueProbability)}</div>
              <ProgressBar value={isNum(frame?.fatigueProbability) ? frame!.fatigueProbability! * 100 : null} color={C.teal} className="mt-2" />
              <div className="mt-5 text-[11px] uppercase tracking-widest text-dim">Risk Score</div>
              <div className="num mt-1 text-3xl font-light" style={{ color: riskColor(frame?.riskLevel, frame?.riskScore) }}>
                {isNum(frame?.riskScore) ? Math.round(frame!.riskScore!) : '—'}
              </div>
              <ProgressBar value={frame?.riskScore} color={riskColor(frame?.riskLevel, frame?.riskScore)} className="mt-2" />
              <div className="mt-2"><RiskBadge level={frame?.riskLevel} score={frame?.riskScore} /></div>
              <div className="mt-5">
                <KV k="位置" v={duration(pos)} />
                <KV k="倍速" v={`${frame?.speed ?? replay?.speed ?? speed}×`} />
                <KV k="论文阶段" v={PAPER_STAGES.find((p) => pos >= p.start && pos < p.end)?.name.split(' ').slice(1).join(' ') || '—'} />
              </div>
            </Card>
          </div>

          <Card title="疲劳概率 / 风险随回放位置变化" className="mt-5">
            {live.replayHistory.length ? <EChart option={progressOption} height={260} /> : <Empty text="开始回放后绘制" className="!py-8" />}
          </Card>
        </>
      )}
      <Disclaimer className="mt-4" />
    </div>
  )
}

export default function ReplayPage() {
  return (
    <Suspense>
      <ReplayInner />
    </Suspense>
  )
}
