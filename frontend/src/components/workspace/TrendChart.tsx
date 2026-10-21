'use client'
// Generic trend line drawn straight on the surface: fixed y range, dashed thresholds, teal line + soft area,
// labelled start / end on the x axis. Width follows the container, so text never stretches.
import { useEffect, useId, useRef, useState } from 'react'
import { CHART } from './chart'
import { C } from './palette'

export interface TrendPoint {
  x: number
  y: number
}

const PAD = { l: 34, r: 16, t: 12, b: 24 }

export default function TrendChart({
  points,
  yMax = 100,
  ticks = [0, 50, 100],
  thresholds = [],
  height = 200,
  xLabel,
  yFormat = (v: number) => String(v),
  empty = '还没有数据'
}: {
  points: TrendPoint[]
  yMax?: number
  ticks?: number[]
  thresholds?: number[]
  height?: number
  xLabel?: (x: number) => string
  yFormat?: (v: number) => string
  empty?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const gid = `tg${useId().replace(/:/g, '')}`

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const plotW = Math.max(0, w - PAD.l - PAD.r)
  const plotH = height - PAD.t - PAD.b
  const yOf = (v: number) => PAD.t + plotH - (Math.max(0, Math.min(yMax, v)) / yMax) * plotH
  const n = points.length
  const x0 = n ? points[0].x : 0
  const x1 = n ? points[n - 1].x : 1
  const xOf = (x: number) => PAD.l + (n <= 1 ? plotW / 2 : ((x - x0) / (x1 - x0 || 1)) * plotW)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.x).toFixed(1)} ${yOf(p.y).toFixed(1)}`).join(' ')
  const area = n > 1 ? `${line} L${xOf(x1).toFixed(1)} ${yOf(0)} L${xOf(x0).toFixed(1)} ${yOf(0)} Z` : ''

  return (
    <div ref={wrapRef} className="w-full">
      {w > 0 && (
        <svg width={w} height={height} role="img">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.teal} stopOpacity="0.22" />
              <stop offset="100%" stopColor={C.teal} stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1={PAD.l} x2={PAD.l + plotW} y1={yOf(0)} y2={yOf(0)} stroke={CHART.grid} strokeOpacity={CHART.gridOpacity} />
          {thresholds.map((v) => (
            <line key={v} x1={PAD.l} x2={PAD.l + plotW} y1={yOf(v)} y2={yOf(v)} stroke={C.ink} strokeOpacity="0.16" strokeDasharray="3 4" />
          ))}
          {ticks.map((v) => (
            <text key={v} x={PAD.l - 8} y={yOf(v)} textAnchor="end" dominantBaseline="middle" fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
              {yFormat(v)}
            </text>
          ))}
          {n > 1 && (
            <>
              <path d={area} fill={`url(#${gid})`} className="mg-fade-up-late" />
              <path d={line} pathLength={1} className="mg-draw" fill="none" stroke={CHART.line} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}
          {n > 0 && xLabel && (
            <>
              <text x={PAD.l} y={height - 5} fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
                {xLabel(x0)}
              </text>
              <text x={PAD.l + plotW} y={height - 5} textAnchor="end" fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
                {xLabel(x1)}
              </text>
            </>
          )}
          {n === 0 && (
            <text x={PAD.l + plotW / 2} y={PAD.t + plotH / 2} textAnchor="middle" fontSize="13" fill={C.ink} fillOpacity="0.4">
              {empty}
            </text>
          )}
        </svg>
      )}
    </div>
  )
}
