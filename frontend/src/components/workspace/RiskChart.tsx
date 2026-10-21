'use client'
// =============================================================================
// Risk evolution — flat SVG drawn straight on the surface: light bands for the three risk ranges (0–30 / 30–60 /
// 60–100, the last in a pale rose), dashed thresholds, a teal line with a gradient area and the latest value
// marked. x is numeric (an index for the live view, elapsed seconds for the report); optional markers show where
// alerts (dot) and interventions (ring) happened. Width follows the container, so text never stretches.
// =============================================================================
import { useEffect, useId, useRef, useState } from 'react'
import { CHART } from './chart'
import { C } from './palette'

export interface RiskPoint {
  x: number
  y: number
}

export interface RiskMarker {
  x: number
  kind: 'alert' | 'intervention'
  high?: boolean
  label?: string
}

const PAD = { l: 34, r: 30, t: 14, b: 26 }

export default function RiskChart({
  points,
  markers = [],
  height = 220,
  caption = ['早', '现在'],
  xLabel
}: {
  points: RiskPoint[]
  markers?: RiskMarker[]
  height?: number
  caption?: [string, string]
  /** formats the first / last x below the axis (overrides caption) */
  xLabel?: (x: number) => string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const gid = `rg${useId().replace(/:/g, '')}`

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
  const yOf = (v: number) => PAD.t + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH
  const n = points.length
  const x0 = n ? points[0].x : 0
  const x1 = n ? points[n - 1].x : 1
  const span = x1 - x0 || 1
  const xOf = (x: number) => PAD.l + (n <= 1 ? plotW : ((x - x0) / span) * plotW)

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.x).toFixed(1)} ${yOf(p.y).toFixed(1)}`).join(' ')
  const area = n > 1 ? `${line} L${xOf(x1).toFixed(1)} ${yOf(0)} L${xOf(x0).toFixed(1)} ${yOf(0)} Z` : ''
  const lastP = points[n - 1]
  const yAt = (x: number) => {
    if (!n) return yOf(0)
    let best = points[0]
    for (const p of points) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p
    return yOf(best.y)
  }
  const visibleMarkers = markers.filter((m) => n > 1 && m.x >= x0 && m.x <= x1)
  const labels: [string, string] = xLabel && n ? [xLabel(x0), xLabel(x1)] : caption

  return (
    <div ref={wrapRef} className="w-full">
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label="风险评分演化曲线">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.teal} stopOpacity="0.24" />
              <stop offset="100%" stopColor={C.teal} stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect x={PAD.l} y={yOf(100)} width={plotW} height={yOf(60) - yOf(100)} fill={C.risk50} />
          <rect x={PAD.l} y={yOf(60)} width={plotW} height={yOf(30) - yOf(60)} fill="#F0F6F3" />
          {[30, 60].map((v) => (
            <line key={v} x1={PAD.l} x2={PAD.l + plotW} y1={yOf(v)} y2={yOf(v)} stroke={C.ink} strokeOpacity="0.14" strokeDasharray="3 4" />
          ))}
          {[0, 30, 60, 100].map((v) => (
            <text key={v} x={PAD.l - 8} y={yOf(v)} textAnchor="end" dominantBaseline="middle" fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
              {v}
            </text>
          ))}

          {visibleMarkers.map((m, i) => (
            <line key={`g${i}`} x1={xOf(m.x)} x2={xOf(m.x)} y1={PAD.t} y2={yOf(0)} stroke={CHART.grid} strokeOpacity={CHART.gridOpacity} />
          ))}

          {n > 1 && (
            <>
              <path d={area} fill={`url(#${gid})`} className="mg-fade-up-late" />
              <path d={line} pathLength={1} className="mg-draw" fill="none" stroke={CHART.line} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}

          {visibleMarkers.map((m, i) => {
            const cx = xOf(m.x)
            const cy = yAt(m.x)
            return m.kind === 'alert' ? (
              <circle key={`m${i}`} cx={cx} cy={cy} r="4" fill={m.high ? C.risk : C.teal}>
                {m.label && <title>{m.label}</title>}
              </circle>
            ) : (
              <circle key={`m${i}`} cx={cx} cy={cy} r="5" fill={C.g50} stroke={C.teal700} strokeWidth="1.8">
                {m.label && <title>{m.label}</title>}
              </circle>
            )
          })}

          {lastP && (
            <circle cx={xOf(lastP.x)} cy={yOf(lastP.y)} r="4.5" fill={C.white} stroke={lastP.y >= 60 ? C.risk : C.teal} strokeWidth="2" />
          )}

          <text x={PAD.l} y={height - 6} fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
            {labels[0]}
          </text>
          <text x={PAD.l + plotW} y={height - 6} textAnchor="end" fontSize={CHART.axisFont} fill={CHART.axisFill} fillOpacity={CHART.axisOpacity}>
            {labels[1]}
          </text>
          {n === 0 && (
            <text x={PAD.l + plotW / 2} y={PAD.t + plotH / 2} textAnchor="middle" fontSize="13" fill={C.ink} fillOpacity="0.4">
              还没有风险数据
            </text>
          )}
        </svg>
      )}
    </div>
  )
}
