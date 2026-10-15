'use client'
// =============================================================================
// useSessionSocket — one WebSocket per session:
//   ws(s)://<WS_BASE>/session/{sessionId}?token=<JWT>
// • auto-reconnect with exponential back-off (1 s → 15 s)
// • typed dispatch of EMG_FRAME / AI_RESULT / FEATURE_UPDATE / RISK_UPDATE /
//   SIGNAL_QUALITY / ALERT / SESSION_STATUS / REPLAY_FRAME
// • waveform kept in fixed-size Float32Array ring buffers (no per-sample
//   React state); downsampled to ≤ displayRate Hz with peak-preserving
//   decimation; React state flushed at ~10 fps only when something changed.
// =============================================================================
import { useCallback, useEffect, useRef, useState } from 'react'
import { WS_BASE, getToken } from '@/lib/api'
import type {
  AiResultData,
  AlertData,
  ChannelFeatures,
  Channels,
  FeatureSet,
  ReplayFrameData,
  RiskUpdateData,
  SessionStatus,
  SignalQuality,
  WsMessage
} from '@/lib/types'

export type SocketState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'

export interface TimedAi extends AiResultData {
  t: number
}
export interface TimedRisk extends RiskUpdateData {
  t: number
}
export interface TimedSqi extends SignalQuality {
  t: number
}
export interface LiveAlert extends AlertData {
  id: string
  sessionId: string
  t: number
}

export interface LiveSnapshot {
  state: SocketState
  connectedAt: number | null
  lastMessageAt: number | null
  messageCount: number
  frameRate: number // incoming EMG frames per second
  ai: TimedAi | null
  aiHistory: TimedAi[]
  features: FeatureSet | null
  /** per-electrode rms / mdf / multiPeakRatio / peakCount (FEATURE_UPDATE.data.perChannel) */
  channelFeatures: ChannelFeatures | null
  risk: TimedRisk | null
  riskHistory: TimedRisk[]
  signalQuality: TimedSqi | null
  sqiHistory: TimedSqi[]
  alerts: LiveAlert[]
  sessionStatus: SessionStatus | null
  replay: (ReplayFrameData & { t: number }) | null
  replayHistory: { position: number; fatigueProbability?: number; riskScore?: number }[]
  waveVersion: number
}

export interface WaveSeries {
  rate: number
  channels: Record<string, number[][]> // [[tSec, value], ...]  tSec ∈ [-window, 0]
}

interface Options {
  enabled?: boolean
  windowSeconds?: number
  displayRate?: number
  historySize?: number
  onAlert?: (a: LiveAlert) => void
  onMessage?: (m: WsMessage) => void
}

/** Hard cap on buffered channels (12-electrode patch + legacy LEFT/RIGHT, with headroom). */
const MAX_CHANNELS = 16

class Ring {
  buf: Float32Array
  idx = 0
  count = 0
  constructor(size: number) {
    this.buf = new Float32Array(size)
  }
  push(v: number) {
    this.buf[this.idx] = v
    this.idx = (this.idx + 1) % this.buf.length
    if (this.count < this.buf.length) this.count++
  }
  toArray(): Float32Array {
    const n = this.count
    const out = new Float32Array(n)
    const start = (this.idx - n + this.buf.length) % this.buf.length
    for (let i = 0; i < n; i++) out[i] = this.buf[(start + i) % this.buf.length]
    return out
  }
  clear() {
    this.idx = 0
    this.count = 0
  }
}

function emptySnapshot(): LiveSnapshot {
  return {
    state: 'idle',
    connectedAt: null,
    lastMessageAt: null,
    messageCount: 0,
    frameRate: 0,
    ai: null,
    aiHistory: [],
    features: null,
    channelFeatures: null,
    risk: null,
    riskHistory: [],
    signalQuality: null,
    sqiHistory: [],
    alerts: [],
    sessionStatus: null,
    replay: null,
    replayHistory: [],
    waveVersion: 0
  }
}

export function useSessionSocket(sessionId: string | null | undefined, opts: Options = {}) {
  const { enabled = true, windowSeconds = 10, displayRate = 250, historySize = 600 } = opts
  const optsRef = useRef(opts)
  optsRef.current = opts

  const snap = useRef<LiveSnapshot>(emptySnapshot())
  const dirty = useRef(false)
  const rings = useRef<Map<string, Ring>>(new Map())
  const decim = useRef<Map<string, { acc: number; best: number; n: number }>>(new Map())
  const frameTimes = useRef<number[]>([])
  const [state, setState] = useState<LiveSnapshot>(snap.current)
  const wsRef = useRef<WebSocket | null>(null)

  const ringSize = Math.max(1, Math.round(windowSeconds * displayRate))

  const getRing = useCallback(
    (ch: string) => {
      let r = rings.current.get(ch)
      if (!r || r.buf.length !== ringSize) {
        r = new Ring(ringSize)
        rings.current.set(ch, r)
      }
      return r
    },
    [ringSize]
  )

  const pushChannels = useCallback(
    (channels: Channels | undefined, samplingRate: number) => {
      if (!channels) return
      const rate = samplingRate > 0 ? samplingRate : 1000
      const factor = Math.max(1, Math.round(rate / displayRate))
      // channels are dynamic: CH1..CH12 for the FES patch, LEFT/RIGHT for legacy sessions
      for (const ch of Object.keys(channels)) {
        const arr = (channels as Record<string, number[] | undefined>)[ch]
        if (!arr || !arr.length) continue
        if (!rings.current.has(ch) && rings.current.size >= MAX_CHANNELS) continue
        const ring = getRing(ch)
        if (factor === 1) {
          for (let i = 0; i < arr.length; i++) ring.push(arr[i])
          continue
        }
        // peak-preserving decimation: keep the sample with largest |x| per block
        let d = decim.current.get(ch)
        if (!d) {
          d = { acc: 0, best: 0, n: 0 }
          decim.current.set(ch, d)
        }
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i]
          if (d.n === 0 || Math.abs(v) > Math.abs(d.best)) d.best = v
          d.n++
          if (d.n >= factor) {
            ring.push(d.best)
            d.n = 0
          }
        }
      }
      snap.current = { ...snap.current, waveVersion: snap.current.waveVersion + 1 }
      dirty.current = true
    },
    [displayRate, getRing]
  )

  const resetBuffers = useCallback(() => {
    rings.current.forEach((r) => r.clear())
    decim.current.clear()
    snap.current = { ...snap.current, waveVersion: snap.current.waveVersion + 1, replayHistory: [] }
    dirty.current = true
  }, [])

  /** Waveform for charts: [[tSec, v]...] with t ∈ [-window, 0]. */
  const getWaveform = useCallback((): WaveSeries => {
    const out: Record<string, number[][]> = {}
    rings.current.forEach((ring, ch) => {
      const a = ring.toArray()
      const n = a.length
      const pts: number[][] = new Array(n)
      for (let i = 0; i < n; i++) pts[i] = [(i - n + 1) / displayRate, a[i]]
      out[ch] = pts
    })
    return { rate: displayRate, channels: out }
  }, [displayRate])

  const handle = useCallback(
    (msg: WsMessage) => {
      const now = Date.now()
      const cap = historySize
      const s = snap.current
      let next: LiveSnapshot = { ...s, lastMessageAt: now, messageCount: s.messageCount + 1 }
      switch (msg.type) {
        case 'EMG_FRAME': {
          const ft = frameTimes.current
          ft.push(now)
          while (ft.length && now - ft[0] > 2000) ft.shift()
          next.frameRate = ft.length / 2
          snap.current = next
          pushChannels(msg.data?.channels, msg.data?.samplingRate)
          next = snap.current
          break
        }
        case 'AI_RESULT': {
          const ai = { ...msg.data, t: msg.timestamp ?? now }
          next.ai = ai
          next.aiHistory = [...s.aiHistory, ai].slice(-cap)
          break
        }
        case 'FEATURE_UPDATE': {
          // per-electrode indicators are kept apart so `features` stays a flat numeric set
          const { perChannel, ...flat } = (msg.data || {}) as FeatureSet & { perChannel?: ChannelFeatures }
          next.features = { ...(s.features || {}), ...(flat as FeatureSet) }
          if (perChannel) next.channelFeatures = perChannel
          break
        }
        case 'RISK_UPDATE': {
          const r = { ...msg.data, t: msg.timestamp ?? now }
          next.risk = r
          next.riskHistory = [...s.riskHistory, r].slice(-cap)
          break
        }
        case 'SIGNAL_QUALITY': {
          const q = { ...(s.signalQuality || {}), ...msg.data, t: msg.timestamp ?? now }
          next.signalQuality = q
          next.sqiHistory = [...s.sqiHistory, q].slice(-cap)
          break
        }
        case 'ALERT': {
          const a: LiveAlert = {
            ...msg.data,
            id: `${msg.timestamp ?? now}-${Math.random().toString(36).slice(2, 7)}`,
            sessionId: msg.sessionId,
            t: msg.timestamp ?? now
          }
          next.alerts = [...s.alerts, a].slice(-50)
          optsRef.current.onAlert?.(a)
          break
        }
        case 'SESSION_STATUS':
          next.sessionStatus = msg.data?.status ?? null
          break
        case 'REPLAY_FRAME': {
          const d = msg.data
          next.replay = { ...d, t: now }
          next.replayHistory = [
            ...s.replayHistory,
            { position: d.positionSecond, fatigueProbability: d.fatigueProbability, riskScore: d.riskScore }
          ].slice(-2000)
          snap.current = next
          pushChannels(d.channels, d.samplingRate ?? 1000)
          next = snap.current
          break
        }
        default:
          break
      }
      snap.current = next
      dirty.current = true
      optsRef.current.onMessage?.(msg)
    },
    [historySize, pushChannels]
  )

  // flush loop ~10 fps
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirty.current) {
        dirty.current = false
        setState(snap.current)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  // connection lifecycle
  useEffect(() => {
    snap.current = emptySnapshot()
    rings.current.clear()
    decim.current.clear()
    dirty.current = true
    if (!sessionId || !enabled || typeof window === 'undefined') return

    let disposed = false
    let attempt = 0
    let timer: number | undefined

    const setConn = (st: SocketState, extra: Partial<LiveSnapshot> = {}) => {
      snap.current = { ...snap.current, state: st, ...extra }
      dirty.current = true
    }

    const connect = () => {
      if (disposed) return
      const token = getToken() || ''
      const base = WS_BASE.startsWith('/')
        ? `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}${WS_BASE}`
        : WS_BASE
      const url = `${base}/session/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(token)}`
      setConn(attempt === 0 ? 'connecting' : 'reconnecting')
      let ws: WebSocket
      try {
        ws = new WebSocket(url)
      } catch {
        schedule()
        return
      }
      wsRef.current = ws
      ws.onopen = () => {
        attempt = 0
        setConn('open', { connectedAt: Date.now() })
      }
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return
        try {
          const parsed = JSON.parse(ev.data) as WsMessage | WsMessage[]
          if (Array.isArray(parsed)) parsed.forEach(handle)
          else if (parsed && typeof parsed === 'object' && 'type' in parsed) handle(parsed)
        } catch {
          /* ignore malformed */
        }
      }
      ws.onerror = () => {
        /* onclose follows */
      }
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null
        if (disposed) return
        schedule()
      }
    }
    const schedule = () => {
      if (disposed) return
      attempt++
      const delay = Math.min(15000, 1000 * 2 ** Math.min(attempt - 1, 4))
      setConn('reconnecting')
      timer = window.setTimeout(connect, delay)
    }
    connect()

    return () => {
      disposed = true
      if (timer) window.clearTimeout(timer)
      const ws = wsRef.current
      wsRef.current = null
      if (ws) {
        ws.onclose = null
        ws.onmessage = null
        try {
          ws.close()
        } catch {
          /* noop */
        }
      }
      snap.current = { ...snap.current, state: 'closed' }
      dirty.current = true
    }
  }, [sessionId, enabled, handle])

  const dismissAlert = useCallback((id: string) => {
    snap.current = { ...snap.current, alerts: snap.current.alerts.filter((a) => a.id !== id) }
    dirty.current = true
  }, [])

  return { ...state, getWaveform, resetBuffers, dismissAlert }
}

export type SessionSocket = ReturnType<typeof useSessionSocket>
