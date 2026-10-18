'use client'
// STFT spectrogram of the stored raw sEMG (computed by the gateway) with the per-column median frequency overlaid.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { clock } from '@/components/workspace/context'
import { INPUT_CLS } from '@/components/workspace/ui'

const STOPS: [number, number, number][] = [
  [251, 250, 247],
  [214, 236, 231],
  [124, 199, 188],
  [47, 143, 134],
  [29, 78, 74]
]
const F_TICKS = [50, 100, 200, 300, 400]
const H = 240

function color(t: number): [number, number, number] {
  const v = Math.min(1, Math.max(0, t)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(v))
  const f = v - i
  const a = STOPS[i]
  const b = STOPS[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

export default function Spectrogram({ sessionId, poll }: { sessionId: string; poll?: { interval: number; keepPrevious: boolean } }) {
  const [channel, setChannel] = useState('')
  const res = useApi(() => api.sessions.spectrogram(sessionId, { channel, columns: 180 }), [sessionId, channel], poll)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const d = res.data

  useEffect(() => {
    const el = canvas.current
    if (!el || !d?.power.length) return
    const cols = d.power.length
    const rows = d.freqs.length
    el.width = cols
    el.height = rows
    const ctx = el.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(cols, rows)
    const span = d.maxDb - d.minDb || 1
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const [R, G, B] = color(Math.pow(Math.max(0, (d.power[c][r] - d.minDb) / span), 1.6))
        const o = ((rows - 1 - r) * cols + c) * 4
        img.data[o] = R
        img.data[o + 1] = G
        img.data[o + 2] = B
        img.data[o + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }, [d])

  if (res.error && !d) return <p className="text-[13px] text-ink/50">{res.error.message}</p>
  if (!d) return <p className="text-[13px] text-ink/45">正在计算时频图…</p>

  const fLo = d.freqs[0]
  const fHi = d.freqs[d.freqs.length - 1]
  const y = (f: number) => (1 - (f - fLo) / (fHi - fLo)) * 100
  const n = d.times.length
  const x = (i: number) => ((i + 0.5) / n) * 100
  const line = d.mdf.map((f, i) => `${x(i).toFixed(2)},${y(f).toFixed(2)}`).join(' ')
  const tTicks = [0, 0.25, 0.5, 0.75, 1].map((p) => d.fromSecond + p * (d.toSecond - d.fromSecond))
  const h = hover ?? n - 1
  const k = Math.max(1, Math.floor(n / 6))
  const first = d.mdf.slice(0, k).reduce((a, b) => a + b, 0) / k
  const last = d.mdf.slice(-k).reduce((a, b) => a + b, 0) / k

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <p className="text-[13px] text-ink/60">
          {hover === null ? '最新' : '悬停处'} {clock(d.times[h])} · MDF{' '}
          <span className="font-medium text-[#B8625C]">{d.mdf[h]?.toFixed(0)} Hz</span> · MNF {d.mnf[h]?.toFixed(0)} Hz
          <span className="ml-3 text-ink/40">
            前 1/6 平均 MDF {first.toFixed(0)} Hz → 后 1/6 {last.toFixed(0)} Hz
          </span>
        </p>
        <select className={`${INPUT_CLS} !w-auto`} value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="通道">
          <option value="">全部通道平均</option>
          {d.channels.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-[34px_1fr] gap-x-2">
        <div className="relative" style={{ height: H }}>
          {F_TICKS.filter((f) => f >= fLo && f <= fHi).map((f) => (
            <span key={f} className="absolute right-0 -translate-y-1/2 text-[10px] tabular-nums text-ink/45" style={{ top: `${y(f)}%` }}>
              {f}
            </span>
          ))}
        </div>
        <div
          className="relative overflow-hidden rounded-[6px] border border-[#E3DED3]"
          style={{ height: H }}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))))
          }}
          onMouseLeave={() => setHover(null)}
        >
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ imageRendering: 'auto' }} aria-label="STFT 时频图" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
            {F_TICKS.map((f) => (
              <line key={f} x1={0} x2={100} y1={y(f)} y2={y(f)} stroke="#fff" strokeOpacity={0.35} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
            ))}
            <polyline points={line} fill="none" stroke="#D9775F" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={100} stroke="#1D4E4A" strokeOpacity={0.5} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          </svg>
          <span className="absolute left-2 top-1.5 text-[10px] text-ink/45">Hz</span>
        </div>
        <div />
        <div className="relative mt-1 h-4">
          {tTicks.map((t, i) => (
            <span
              key={i}
              className="absolute text-[10px] tabular-nums text-ink/45"
              style={{ left: `${i * 25}%`, transform: i === 0 ? 'none' : i === 4 ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              {clock(t)}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-ink/55">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${STOPS.map((s) => `rgb(${s.join(',')})`).join(',')})` }} />
          能量低 → 高
        </span>
        <span className="flex items-center gap-2">
          <span className="h-0.5 w-6 bg-[#D9775F]" />
          MDF 中值频率
        </span>
        {d.sourceType === 'SIMULATION' && <span className="text-ink/40">仿真数据</span>}
      </div>
      <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-ink/45">
        颜色越深，该时刻该频率的肌电能量越高。肌肉疲劳时能量向低频集中，MDF 线随之下移。全程均匀取 {n} 列，每列为 {d.segmentsPerColumn} 段 {d.nfft} 点
        Hann 窗 FFT 的平均（采样率 {d.samplingRate} Hz，频率分辨率约 {(d.samplingRate / d.nfft).toFixed(1)} Hz），显示 {Math.round(fLo)}–{Math.round(fHi)} Hz。
        仅用于观察趋势，不作为诊断依据。
      </p>
    </div>
  )
}
