'use client'
// =============================================================================
// Overview centre piece — the back-view body (react-native-body-highlighter, MIT — see site/bodyBack.ts) on the
// landing's teal gradient, drawn as one instrument: a risk gauge arched over the head (outer: risk score 0–100,
// inner: fatigue probability), the 12-electrode patch at L4–L5 with a rotating lens, and twelve channel read-outs
// on leader lines (CH1–CH6 left erector spinae on the viewer's left — back view, so the subject's left is on the
// left). Hovering a read-out lights its electrode and line; the cursor carries a crosshair naming the spinal level.
// While a session runs a scan band sweeps the silhouette and the patch pulses.
// =============================================================================
import { useId, useRef, useState } from 'react'
import type { ChannelFeatures, ChannelType, RiskLevel, SignalQuality } from '@/lib/types'
import { BODY_MUSCLES, BODY_OUTLINE } from '@/components/site/bodyBack'

export const VB = { x: 434, y: -70, w: 1300, h: 1450 }
const SPINE_X = 1083.5
const PATCH = { x: 1019, y: 552, w: 129, h: 66 }
const PATCH_C = { x: PATCH.x + PATCH.w / 2, y: PATCH.y + PATCH.h / 2 }
const EX = [1028.5, 1050.5, 1072.5, 1094.5, 1116.5, 1138.5]
const EY = [562, 608]
const G = { cx: SPINE_X, cy: 700, r: 690, a0: -140, a1: -40 }
const LABEL_W = 272
const LABEL_Y0 = 404
const LABEL_DY = 86
const BOX = { left: 466, right: 1424 }

const LUMBAR: Record<RiskLevel, string> = { LOW: '#CFEBE5', MEDIUM: '#2F7F78', HIGH: '#B8625C' }

const rad = (d: number) => (d * Math.PI) / 180
const polar = (r: number, a: number): [number, number] => [G.cx + r * Math.cos(rad(a)), G.cy + r * Math.sin(rad(a))]
const angleOf = (v: number) => G.a0 + ((G.a1 - G.a0) * Math.max(0, Math.min(100, v))) / 100
function arc(r: number, from: number, to: number) {
  const [x0, y0] = polar(r, from)
  const [x1, y1] = polar(r, to)
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`
}

/** channel -> electrode centre (CH1–CH6 viewer-left columns, CH7–CH12 viewer-right; 3 per row) */
function electrodeOf(i: number): [number, number] {
  const right = i >= 6
  const k = i % 6
  return [EX[(right ? 3 : 0) + (k % 3)], EY[Math.floor(k / 3)]]
}

const GOLD = '#D2AE48'
const GOLD_DEEP = '#A9862A'

/** serpentine interconnect between two islands — the stretchable bridge of the polyimide mesh */
function serpentine([x0, y0]: [number, number], [x1, y1]: [number, number], waves = 2, amp = 3.2) {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 1
  const [nx, ny] = [-dy / len, dx / len]
  const n = waves * 2
  let d = `M${x0.toFixed(1)} ${y0.toFixed(1)}`
  for (let k = 0; k < n; k++) {
    const t0 = k / n
    const t1 = (k + 1) / n
    const tm = (t0 + t1) / 2
    const a = k % 2 ? -amp : amp
    d += ` Q${(x0 + dx * tm + nx * a * 2).toFixed(1)} ${(y0 + dy * tm + ny * a * 2).toFixed(1)} ${(x0 + dx * t1).toFixed(1)} ${(y0 + dy * t1).toFixed(1)}`
  }
  return d
}

/** eight-point island that carries one gold electrode */
function star(cx: number, cy: number, ro = 7.5, ri = 3.8) {
  return (
    Array.from({ length: 16 }, (_, k) => {
      const r = k % 2 ? ri : ro
      const a = (Math.PI * k) / 8 - Math.PI / 2
      return `${k ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`
    }).join(' ') + ' Z'
  )
}

/** island-bridge mesh: row and column neighbours joined by a serpentine, cross-braced between the rows */
const MESH = (() => {
  const nodes = EY.flatMap((y) => EX.map((x) => [x, y] as [number, number]))
  const at = (r: number, c: number) => nodes[r * EX.length + c]
  const out: string[] = []
  EY.forEach((_, r) =>
    EX.forEach((__, c) => {
      if (c < EX.length - 1) out.push(serpentine(at(r, c), at(r, c + 1)))
      if (r < EY.length - 1) {
        out.push(serpentine(at(r, c), at(r + 1, c), 3, 3.6))
        if (c % 2 === 0 && c < EX.length - 1) out.push(serpentine(at(r, c), at(r + 1, c + 1), 3, 2.4))
      }
    })
  )
  return out.join(' ')
})()

const REGIONS: [number, string][] = [
  [230, '头部'],
  [300, '颈椎 C1–C7'],
  [486, '胸椎 T1–T12'],
  [556, '腰椎 L1–L3'],
  [616, '腰椎 L4–L5 · 贴片'],
  [720, '骶骨 · 骨盆'],
  [1010, '大腿'],
  [1500, '小腿 · 足']
]
const regionAt = (y: number) => REGIONS.find(([lim]) => y < lim)?.[1] ?? ''

const CHANNELS: ChannelType[] = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6', 'CH7', 'CH8', 'CH9', 'CH10', 'CH11', 'CH12']

const f1 = (v: number | undefined, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—')

export default function OverviewFigure({
  score,
  fatigue,
  level,
  live,
  quality,
  channelFeatures
}: {
  score: number | null
  fatigue: number | null
  level: RiskLevel | null
  live: boolean
  quality: SignalQuality | null | undefined
  channelFeatures: ChannelFeatures | null | undefined
}) {
  const uid = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [cursor, setCursor] = useState<[number, number] | null>(null)
  const high = level === 'HIGH'

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM()
    if (!svg || !m) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    setCursor([p.x, p.y])
  }

  const scoreA = angleOf(score ?? 0)
  const fatA = angleOf((fatigue ?? 0) * 100)
  const per = quality?.perChannel ?? {}

  return (
    <svg
      ref={svgRef}
      viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
      className="ov-figure h-full w-full select-none"
      onMouseMove={onMove}
      onMouseLeave={() => setCursor(null)}
      role="img"
      aria-label="人体背面示意：腰部 L4–L5 处的 12 通道贴片、每个通道的信号读数与风险仪表"
    >
      <defs>
        <linearGradient id={`scan${uid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="0.85" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`body${uid}`}>
          <path d={BODY_OUTLINE} />
        </clipPath>
      </defs>

      {/* ---------------- gauge */}
      <g className="ov-gauge">
        <circle cx={G.cx} cy={G.cy} r={G.r} fill="none" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={1.5} />
        {Array.from({ length: 101 }, (_, v) => {
          const a = angleOf(v)
          const major = v % 10 === 0
          const [x0, y0] = polar(G.r, a)
          const [x1, y1] = polar(G.r - (major ? 30 : 14), a)
          const on = score !== null && v <= score
          return (
            <line
              key={v}
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              stroke={on ? (high && v >= 60 ? '#F6D5D1' : '#FFFFFF') : '#FFFFFF'}
              strokeOpacity={on ? 1 : major ? 0.5 : 0.25}
              strokeWidth={major ? 2.5 : 1.5}
            />
          )
        })}
        {[0, 50, 100].map((v) => {
          const [x, y] = polar(G.r + 34, angleOf(v))
          return (
            <text key={v} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={26} fill="#FFFFFF" fillOpacity={0.75} className="tabular-nums">
              {v}
            </text>
          )
        })}
        <path d={arc(G.r - 56, G.a0, G.a1)} fill="none" stroke="#FFFFFF" strokeOpacity={0.2} strokeWidth={6} strokeLinecap="round" />
        {score !== null && (
          <>
            <path d={arc(G.r + 10, G.a0, Math.max(G.a0 + 0.01, scoreA))} fill="none" stroke={high ? '#F6D5D1' : '#FFFFFF'} strokeWidth={5} strokeLinecap="round" />
            <g transform={`rotate(${scoreA + 90} ${G.cx} ${G.cy})`}>
              <path d={`M${G.cx} ${G.cy - G.r - 18} l-9 -16 h18 z`} fill="#FFFFFF" />
            </g>
          </>
        )}
        {fatigue !== null && <path d={arc(G.r - 56, G.a0, Math.max(G.a0 + 0.01, fatA))} fill="none" stroke="#A6DB50" strokeWidth={6} strokeLinecap="round" />}
      </g>

      {/* ---------------- body */}
      <g className="ov-body">
        <path d={BODY_OUTLINE} fill="#FFFFFF" />
        {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
          [...parts.common, ...parts.left, ...parts.right].map((d, i) => (
            <path
              key={`${slug}-${i}`}
              d={d}
              fill={slug === 'lower-back' ? (level ? LUMBAR[level] : '#CFEBE5') : slug === 'hair' ? '#94D4C6' : '#FFFFFF'}
              stroke="#CFEBE5"
              strokeWidth={2}
              style={{ transition: 'fill 600ms ease' }}
            />
          ))
        )}
        {Array.from({ length: 10 }, (_, i) => (
          <circle key={i} cx={SPINE_X} cy={332 + i * 22} r={3.5} fill="#94D4C6" />
        ))}
        {live && (
          <g clipPath={`url(#body${uid})`}>
            <rect x={VB.x} width={VB.w} height={160} fill={`url(#scan${uid})`}>
              <animate attributeName="y" from={0} to={1400} dur="5.5s" repeatCount="indefinite" />
            </rect>
          </g>
        )}
      </g>

      {/* ---------------- patch + lens */}
      <g className="ov-patch">
        <circle
          cx={PATCH_C.x}
          cy={PATCH_C.y}
          r={92}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2}
          strokeDasharray="2 10"
          className="animate-[spin_40s_linear_infinite]"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        />
        <circle cx={PATCH_C.x} cy={PATCH_C.y} r={74} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.5} />
        {live && (
          <circle cx={PATCH_C.x} cy={PATCH_C.y} r={74} fill="none" stroke="#FFFFFF" strokeWidth={2}>
            <animate attributeName="r" from={60} to={130} dur="2.4s" repeatCount="indefinite" />
            <animate attributeName="stroke-opacity" from={0.8} to={0} dur="2.4s" repeatCount="indefinite" />
          </circle>
        )}
        {/* flat polyimide ribbon leaving the mesh toward the sacrum */}
        <g stroke={GOLD} strokeWidth={1.4} fill="none">
          {[-6, -2, 2, 6].map((o) => (
            <path key={o} d={`M${SPINE_X + o * 1.6} ${EY[1]} L${SPINE_X + o} ${EY[1] + 22} L${SPINE_X + o} ${EY[1] + 58}`} />
          ))}
        </g>
        <rect x={SPINE_X - 11} y={EY[1] + 58} width={22} height={16} rx={2} fill={GOLD} stroke={GOLD_DEEP} strokeWidth={1} />
        <path d={MESH} fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeOpacity={0.75} strokeLinecap="round" />
        <path d={MESH} fill="none" stroke={GOLD} strokeWidth={1.5} strokeLinecap="round" />
        {CHANNELS.map((ch, i) => {
          const [x, y] = electrodeOf(i)
          const sqi = per[ch]?.sqi
          const bad = typeof sqi === 'number' && sqi < 40
          return (
            <g key={ch}>
              <path d={star(x, y, hover === i ? 10 : 7.5, hover === i ? 5 : 3.8)} fill={GOLD} stroke={GOLD_DEEP} strokeWidth={1} strokeLinejoin="round" />
              <circle
                cx={x}
                cy={y}
                r={hover === i ? 4 : 2.6}
                fill={bad ? '#B8625C' : '#FFF6D8'}
                stroke={hover === i ? '#2F7F78' : 'none'}
                strokeWidth={2}
                style={{ transition: 'r 200ms ease' }}
              />
            </g>
          )
        })}
      </g>

      {/* ---------------- channel read-outs */}
      {CHANNELS.map((ch, i) => {
        const right = i >= 6
        const k = i % 6
        const ly = LABEL_Y0 + k * LABEL_DY
        const bx = right ? BOX.right : BOX.left
        const edge = right ? bx - 10 : bx + LABEL_W + 10
        const [ex, ey] = electrodeOf(i)
        const elbow = right ? 1228 : 940
        const sqi = per[ch]?.sqi
        const cf = channelFeatures?.[ch]
        const on = hover === i
        const dim = hover !== null && !on
        const sub = cf ? `RMS ${f1(typeof cf.rms === 'number' ? cf.rms * 1000 : undefined)}µV · MDF ${f1(cf.mdf, 0)}Hz` : per[ch]?.contact ? `接触 ${per[ch]?.contact}` : '等待信号'
        return (
          <g
            key={ch}
            className="ov-channel cursor-default"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            style={{ opacity: dim ? 0.35 : 1, transition: 'opacity 200ms ease' }}
          >
            <polyline
              className="ov-line"
              points={`${edge},${ly} ${elbow},${ly} ${ex},${ey}`}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={on ? 1 : 0.55}
              strokeWidth={on ? 2.5 : 1.25}
            />
            <circle cx={edge} cy={ly} r={4} fill="#FFFFFF" />
            <rect x={bx - 12} y={ly - 40} width={LABEL_W + 24} height={84} fill="transparent" />
            <text x={bx} y={ly - 8} fontSize={30} fontWeight={500} fill="#FFFFFF" fillOpacity={0.85}>
              {ch}
            </text>
            <text x={bx + LABEL_W} y={ly - 8} fontSize={44} fontWeight={300} fill="#FFFFFF" textAnchor="end" className="tabular-nums">
              {typeof sqi === 'number' ? Math.round(sqi) : '—'}
            </text>
            <text x={bx} y={ly + 22} fontSize={21} fill="#FFFFFF" fillOpacity={on ? 0.85 : 0} className="tabular-nums" style={{ transition: 'fill-opacity 200ms ease' }}>
              {sub}
            </text>
            <rect x={bx} y={ly + 34} width={LABEL_W} height={4} fill="#FFFFFF" fillOpacity={0.25} />
            <rect
              x={bx}
              y={ly + 34}
              width={(LABEL_W * Math.max(0, Math.min(100, sqi ?? 0))) / 100}
              height={4}
              fill={typeof sqi === 'number' && sqi < 40 ? '#F6D5D1' : '#FFFFFF'}
              style={{ transition: 'width 700ms ease' }}
            />
          </g>
        )
      })}


      {/* ---------------- cursor crosshair */}
      {cursor && (
        <g pointerEvents="none">
          <line x1={VB.x} x2={VB.x + VB.w} y1={cursor[1]} y2={cursor[1]} stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1} />
          <line y1={VB.y} y2={VB.y + VB.h} x1={cursor[0]} x2={cursor[0]} stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1} />
          <circle cx={cursor[0]} cy={cursor[1]} r={10} fill="none" stroke="#FFFFFF" strokeWidth={2} />
          <g transform={`translate(${Math.min(cursor[0] + 18, VB.x + VB.w - 390)} ${Math.max(cursor[1] - 18, VB.y + 30)})`}>
            <text x={4} y={0} fontSize={24} fill="#FFFFFF" className="tabular-nums">
              {regionAt(cursor[1])}
            </text>
          </g>
        </g>
      )}
    </svg>
  )
}

