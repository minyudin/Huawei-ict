'use client'
// =============================================================================
// Session · 回放 (/s/[sessionId]/replay) — watch a finished session again.
//   player:   current time / total, speeds (1 · 5 · 20 · 50×, the backend's allowed set), a scrubber whose track is
//             the session's risk heat strip with alert / intervention marks (click or drag to seek, arrow keys
//             ±10 s, click a mark to jump there; before playing it sets the start point), play / pause / stop;
//   readings: risk, fatigue probability and stage at the playhead;
//   waveform: the 12-channel waveform (REPLAY_FRAME data lands in the shared ring buffers);
//   track:    the risk curve drawn as the replay advances.
// Leaving the page stops the replay, so replay data never leaks into the live view.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { Pause, Play, Square } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import type { FatigueStage, FatigueTimelinePoint, Intervention, Replay, RiskEvent } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { pct } from '@/lib/format'
import { ErrorState, LoadingState, RISK_DOT, RiskText, Section, SkeletonChart, SkeletonStats, Spinner, Stat, Stats, riskLevelOf } from '@/components/workspace/ui'
import LiveWaveform from '@/components/workspace/LiveWaveform'
import RiskChart, { type RiskMarker } from '@/components/workspace/RiskChart'
import { buildMarkers } from '@/components/workspace/marks'
import { clock } from '@/components/workspace/context'

const SPEEDS = [1, 5, 20, 50]

const STAGE: Partial<Record<FatigueStage, string>> = {
  NORMAL: '非疲劳期',
  STABLE: '非疲劳期',
  MILD_FATIGUE: '疲劳累积期',
  FATIGUE_ACCUMULATION: '疲劳累积期',
  HIGH_RISK: '过度疲劳期'
}

// ---------------------------------------------------------------- scrubber
function Scrubber({
  total,
  pos,
  points,
  markers,
  onSeek
}: {
  total: number
  pos: number
  points: FatigueTimelinePoint[]
  markers: RiskMarker[]
  onSeek: (sec: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const span = total || 1
  const toSec = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return 0
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * span
  }
  const shown = drag ?? pos
  const pctOf = (s: number) => `${Math.max(0, Math.min(100, (s / span) * 100))}%`

  // risk heat segments along the session
  const sorted = [...points].sort((a, b) => a.elapsedSecond - b.elapsedSecond)
  const segs: { from: number; to: number; tone: string }[] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const lv = riskLevelOf(null, sorted[i].riskScore)
    const tone = lv ? RISK_DOT[lv] : 'bg-ink/15'
    const last = segs[segs.length - 1]
    if (last && last.tone === tone) last.to = sorted[i + 1].elapsedSecond
    else segs.push({ from: sorted[i].elapsedSecond, to: sorted[i + 1].elapsedSecond, tone })
  }

  return (
    <div className="select-none">
      {/* marks */}
      <div className="relative h-4">
        {markers.map((m, i) => (
          <button
            key={i}
            type="button"
            title={`${m.label ?? ''} · ${clock(m.x)}`}
            onClick={() => onSeek(m.x)}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1"
            style={{ left: pctOf(m.x) }}
          >
            {m.kind === 'alert' ? (
              <span className={clsx('block h-1.5 w-1.5 rounded-full', m.high ? 'bg-[#B8625C]' : 'bg-teal')} />
            ) : (
              <span className="block h-2 w-2 rounded-full border-[1.5px] border-[#2F7F78]" />
            )}
          </button>
        ))}
      </div>

      {/* track */}
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label="回放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(span)}
        aria-valuenow={Math.round(shown)}
        aria-valuetext={clock(shown)}
        className="relative h-6 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setDrag(toSec(e.clientX))
        }}
        onPointerMove={(e) => {
          setHover(toSec(e.clientX))
          if (drag !== null) setDrag(toSec(e.clientX))
        }}
        onPointerUp={(e) => {
          if (drag !== null) {
            onSeek(toSec(e.clientX))
            setDrag(null)
          }
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(Math.min(span, shown + 10))
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, shown - 10))
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-[#ECE9E1]">
          {segs.map((s, i) => (
            <span key={i} className={clsx('absolute inset-y-0', s.tone)} style={{ left: pctOf(s.from), width: `${((s.to - s.from) / span) * 100}%` }} />
          ))}
          {/* the part not yet played is veiled */}
          <span className="absolute inset-y-0 right-0 bg-[#FBFAF7]/55" style={{ left: pctOf(shown) }} />
        </div>
        <span
          aria-hidden
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-white"
          style={{ left: pctOf(shown) }}
        />
        {hover !== null && drag === null && (
          <span
            className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] tabular-nums text-white"
            style={{ left: pctOf(hover) }}
          >
            {clock(hover)}
          </span>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- page
export default function SessionReplayPage({ params }: { params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, session: current } = useCurrentSession()
  const liveAll = useLive()
  const mine = sessionId === id
  const session = mine && current?.sessionId === id ? current : null
  const live = mine ? liveAll : null

  const fatigue = useApi(() => api.sessions.fatigueTimeline(id), [id])
  const events = useApi(() => api.sessions.riskEvents(id), [id])
  const ivs = useApi(() => api.sessions.interventions(id), [id])

  const [speed, setSpeed] = useState(20)
  const [startSecond, setStartSecond] = useState(0)
  const [replay, setReplay] = useState<Replay | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const frame = live?.replay && String(live.replay.replayId) === String(replay?.replayId) ? live.replay : null
  const status = frame?.status || replay?.status || null
  const playing = status === 'RUNNING'
  const paused = status === 'PAUSED'
  const ended = status === 'STOPPED' || status === 'FINISHED'
  const active = !!replay && !ended
  const frameTotal = (frame as { durationSeconds?: number } | null)?.durationSeconds
  const total = frameTotal || session?.durationSeconds || 0
  const pos = active || ended ? frame?.positionSecond ?? replay?.positionSecond ?? startSecond : startSecond

  const points = asList<FatigueTimelinePoint>(fatigue.data).filter((p) => typeof p.elapsedSecond === 'number')
  const markers = buildMarkers(points, asList<RiskEvent>(events.data), asList<Intervention>(ivs.data))
  const nearest = points.length
    ? points.reduce((best, p) => (Math.abs(p.elapsedSecond - pos) < Math.abs(best.elapsedSecond - pos) ? p : best), points[0])
    : null
  const history = (live?.replayHistory ?? []).filter((h) => typeof h.riskScore === 'number').map((h) => ({ x: h.position, y: h.riskScore as number }))

  // stop the replay when leaving the page
  const replayRef = useRef<Replay | null>(null)
  replayRef.current = active ? replay : null
  const resetRef = useRef(live?.resetBuffers)
  resetRef.current = live?.resetBuffers
  useEffect(
    () => () => {
      const r = replayRef.current
      if (r) void api.replays.stop(r.replayId).catch(() => undefined)
      resetRef.current?.()
    },
    []
  )

  const run = async (key: string, fn: () => Promise<Replay | void | null | undefined>, patch?: Partial<Replay>) => {
    setBusy(key)
    setErr(null)
    try {
      const r = await fn()
      setReplay((prev) => (r && typeof r === 'object' ? { ...(prev ?? ({} as Replay)), ...r } : prev ? { ...prev, ...patch } : prev))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const start = () =>
    run('start', async () => {
      live?.resetBuffers()
      return api.sessions.replay(id, { speed, startSecond: Math.round(startSecond) })
    })

  const toggle = () => {
    if (!replay || ended) return void start()
    if (playing) return void run('pause', () => api.replays.pause(replay.replayId), { status: 'PAUSED' })
    if (paused) return void run('resume', () => api.replays.resume(replay.replayId), { status: 'RUNNING' })
  }

  const stop = () => replay && void run('stop', () => api.replays.stop(replay.replayId), { status: 'STOPPED' })

  const seek = (sec: number) => {
    const s = Math.max(0, Math.min(total || sec, sec))
    if (!active) {
      setStartSecond(s)
      return
    }
    live?.resetBuffers()
    void run('seek', () => api.replays.seek(replay!.replayId, Math.round(s)), { positionSecond: s })
  }

  const changeSpeed = (s: number) => {
    setSpeed(s)
    if (active) void run('speed', () => api.replays.speed(replay!.replayId, s), { speed: s })
  }

  if (!session)
    return (
      <div className="space-y-14">
        <SkeletonStats />
        <SkeletonChart height={340} />
      </div>
    )

  if (session.status === 'RUNNING' || session.status === 'PAUSED' || session.status === 'CREATED') {
    return (
      <div className="py-6">
        <p className="text-[15px] text-ink">会话结束后才能回放。</p>
        <p className="mt-1.5 text-[13px] text-ink/50">
          这次会话还在进行，可以先在
          <Link href={`/s/${id}`} className="mx-1 text-teal underline-offset-4 hover:underline">实时</Link>
          视图里查看。
        </p>
      </div>
    )
  }

  const stateText = playing ? `回放中 · ${frame?.speed ?? speed}×` : paused ? '已暂停' : ended ? '回放结束' : `从 ${clock(startSecond)} 开始`

  return (
    <div className="space-y-14">
      {/* player */}
      <section data-reveal>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="tabular-nums">
            <span className="text-[30px] leading-none text-ink">{clock(pos)}</span>
            <span className="ml-2 text-[15px] text-ink/40">/ {clock(total)}</span>
          </p>
          <div className="flex items-center gap-4 text-[13px]" role="group" aria-label="回放速度">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => changeSpeed(s)}
                disabled={busy === 'speed'}
                className={clsx('relative pb-1 tabular-nums transition-colors', speed === s ? 'font-medium text-ink' : 'text-ink/40 hover:text-ink')}
              >
                {s}×
                {speed === s && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-ink" />}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <Scrubber total={total} pos={pos} points={points} markers={markers} onSeek={seek} />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={toggle}
            disabled={!!busy && busy !== 'speed'}
            aria-label={playing ? '暂停' : '播放'}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-teal text-white transition-colors hover:bg-[#3E9E96] disabled:opacity-60"
          >
            {busy === 'start' ? <Spinner className="h-4 w-4" /> : playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>
          {active && (
            <button
              type="button"
              onClick={stop}
              disabled={!!busy}
              className="flex items-center gap-1.5 text-[13px] text-ink/55 transition-colors hover:text-ink disabled:opacity-50"
            >
              <Square className="h-3.5 w-3.5" /> 停止
            </button>
          )}
          <span className="text-[13px] text-ink/50">{stateText}</span>
          <span className="ml-auto text-[12px] text-ink/35">点击进度条跳转 · ← → 每次 10 秒</span>
        </div>
        {err && (
          <div className="mt-3">
            <ErrorState message={err} />
          </div>
        )}
      </section>

      {/* readings at the playhead */}
      <Stats cols={3}>
        <Stat
          label="风险评分"
          value={typeof frame?.riskScore === 'number' ? Math.round(frame.riskScore) : typeof nearest?.riskScore === 'number' ? Math.round(nearest.riskScore) : '—'}
          tone={riskLevelOf(frame?.riskLevel ?? null, frame?.riskScore ?? nearest?.riskScore) === 'HIGH' ? 'alert' : 'default'}
          foot={<RiskText level={riskLevelOf(frame?.riskLevel ?? null, frame?.riskScore ?? nearest?.riskScore)} score={null} />}
        />
        <Stat label="疲劳概率" value={pct(frame?.fatigueProbability ?? nearest?.fatigueProbability, 0)} />
        <Stat label="疲劳阶段" value={(nearest && STAGE[nearest.stage]) || '—'} foot={clock(pos)} />
      </Stats>

      <Section title="肌电信号" meta={playing ? '回放中' : active ? '已暂停' : '点击播放开始回放'}>
        {live ? <LiveWaveform getWaveform={live.getWaveform} height={340} /> : <LoadingState />}
      </Section>

      <Section title="回放轨迹" meta={history.length ? `${history.length} 帧` : undefined}>
        {history.length > 1 ? (
          <RiskChart points={history} markers={markers} xLabel={clock} height={200} />
        ) : (
          <p className="text-[13px] text-ink/45">播放后，风险会沿着回放进度画出来。</p>
        )}
      </Section>
    </div>
  )
}
