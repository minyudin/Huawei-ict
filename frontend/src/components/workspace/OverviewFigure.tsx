'use client'
// =============================================================================
// Overview centre piece — the back-view body (react-native-body-highlighter, MIT — see site/bodyBack.ts) drawn as
// an anatomical hologram on the dark stage: translucent fill, hairline musculature, scan-line hatching, a glowing
// spine, and the lumbar erector spinae lit in the risk colour. A gauge arches over the head (outer: risk 0–100,
// inner: fatigue probability); the 2×6 patch sits at L4–L5 in a rotating lens; twelve leader lines carry signal
// packets out to the CH1–CH12 read-outs (CH1–CH6 on the viewer's left — back view, so the subject's left).
// Hovering a read-out lights its electrode and reveals RMS / MDF; the cursor carries a crosshair naming the level.
// =============================================================================
import { useId, useRef, useState } from 'react'
import type { ChannelFeatures, ChannelType, RiskLevel, SignalQuality } from '@/lib/types'
import { BODY_MUSCLES, BODY_OUTLINE } from '@/components/site/bodyBack'

export const VB = { x: 434, y: -70, w: 1300, h: 1450 }
const SPINE_X = 1083.5
const PATCH = { x: 1031, y: 556, w: 105, h: 60 }
const PATCH_C = { x: PATCH.x + PATCH.w / 2, y: PATCH.y + PATCH.h / 2 }
const EX = [1043, 1057, 1071, 1096, 1110, 1124]
const EY = [574, 598]
const G = { cx: SPINE_X, cy: 700, r: 690, a0: -140, a1: -40 }
const LABEL_W = 250
const LABEL_Y0 = 470
const LABEL_DY = 84
const BOX = { left: 476, right: 1442 }

const MINT = '#94D4C6'
const LUMBAR: Record<RiskLevel, string> = { LOW: '#50B9AF', MEDIUM: '#A6DB50', HIGH: '#E07A70' }

const rad = (d: number) => (d * Math.PI) / 180
const polar = (r: number, a: number): [number, number] => [G.cx + r * Math.cos(rad(a)), G.cy + r * Math.sin(rad(a))]
const angleOf = (v: number) => G.a0 + ((G.a1 - G.a0) * Math.max(0, Math.min(100, v))) / 100
function arc(r: number, from: number, to: number) {
  const [x0, y0] = polar(r, from)
  const [x1, y1] = polar(r, to)
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`
}

function electrodeOf(i: number): [number, number] {
  const k = i % 6
  return [EX[(i >= 6 ? 3 : 0) + (k % 3)], EY[Math.floor(k / 3)]]
}

const REGIONS: [number, string][] = [
  [230, '头部'],
  [300, '颈椎 C1–C7'],
  [486, '胸椎 T1–T12'],
  [556, '腰椎 L1–L3'],
  [616, '腰椎 L4–L5'],
  [720, '骶骨 · 骨盆'],
  [1010, '大腿'],
  [1500, '小腿']
]
const regionAt = (y: number) => REGIONS.find(([lim]) => y < lim)?.[1] ?? ''
const CHANNELS: ChannelType[] = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6', 'CH7', 'CH8', 'CH9', 'CH10', 'CH11', 'CH12']
const f1 = (v: number | undefined, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—')
const HATCH = Array.from({ length: 96 }, (_, i) => 100 + i * 13.5)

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
  const heat = level ? LUMBAR[level] : MINT
  const per = quality?.perChannel ?? {}

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const m = svgRef.current?.getScreenCTM()
    if (!m) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    setCursor([p.x, p.y])
  }

  const scoreA = angleOf(score ?? 0)
  const fatA = angleOf((fatigue ?? 0) * 100)
  const id = (k: string) => `${k}${uid}`

  return (
    <svg
      ref={svgRef}
      viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
      className="h-full w-full select-none overflow-visible"
      onMouseMove={onMove}
      onMouseLeave={() => setCursor(null)}
      role="img"
      aria-label="人体背面示意：腰部 L4–L5 处的 12 通道贴片、每个通道的信号质量与风险仪表"
    >
      <defs>
        <radialGradient id={id('fill')} cx={PATCH_C.x} cy={PATCH_C.y - 80} r={760} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={MINT} stopOpacity={0.34} />
          <stop offset="0.55" stopColor={MINT} stopOpacity={0.1} />
          <stop offset="1" stopColor={MINT} stopOpacity={0.03} />
        </radialGradient>
        <radialGradient id={id('halo')}>
          <stop offset="0" stopColor={heat} stopOpacity={0.55} />
          <stop offset="0.4" stopColor={heat} stopOpacity={0.18} />
          <stop offset="1" stopColor={heat} stopOpacity={0} />
        </radialGradient>
        <linearGradient id={id('scan')} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#CFEBE5" stopOpacity="0" />
          <stop offset="0.9" stopColor="#CFEBE5" stopOpacity="0.35" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.9" />
        </linearGradient>
        <filter id={id('glow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={id('soft')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <clipPath id={id('body')}>
          <path d={BODY_OUTLINE} />
        </clipPath>
      </defs>

      {/* ---------------- gauge */}
      <g className="ov-gauge">
        <circle cx={G.cx} cy={G.cy} r={G.r - 86} fill="none" stroke={MINT} strokeOpacity={0.08} strokeWidth={1.5} />
        {Array.from({ length: 101 }, (_, v) => {
          const a = angleOf(v)
          const major = v % 10 === 0
          const [x0, y0] = polar(G.r, a)
          const [x1, y1] = polar(G.r - (major ? 28 : 12), a)
          const on = score !== null && v <= score
          return (
            <line
              key={v}
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              stroke={on ? (v >= 60 && level === 'HIGH' ? '#F2B4AC' : '#FFFFFF') : MINT}
              strokeOpacity={on ? 0.95 : major ? 0.4 : 0.16}
              strokeWidth={major ? 2.5 : 1.5}
            />
          )
        })}
        {[0, 50, 100].map((v) => {
          const [x, y] = polar(G.r + 34, angleOf(v))
          return (
            <text key={v} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={22} fill={MINT} fillOpacity={0.55} className="tabular-nums">
              {v}
            </text>
          )
        })}
        <path d={arc(G.r - 50, G.a0, G.a1)} fill="none" stroke={MINT} strokeOpacity={0.12} strokeWidth={4} strokeLinecap="round" />
        {score !== null && (
          <>
            <path d={arc(G.r + 10, G.a0, Math.max(G.a0 + 0.01, scoreA))} fill="none" stroke={level === 'HIGH' ? '#F2B4AC' : '#FFFFFF'} strokeWidth={4} strokeLinecap="round" filter={`url(#${id('glow')})`} />
            <g transform={`rotate(${scoreA + 90} ${G.cx} ${G.cy})`}>
              <line x1={G.cx} x2={G.cx} y1={G.cy - G.r - 26} y2={G.cy - G.r + 40} stroke="#FFFFFF" strokeWidth={2.5} filter={`url(#${id('glow')})`} />
            </g>
          </>
        )}
        {fatigue !== null && <path d={arc(G.r - 50, G.a0, Math.max(G.a0 + 0.01, fatA))} fill="none" stroke="#A6DB50" strokeWidth={4} strokeLinecap="round" filter={`url(#${id('glow')})`} />}
      </g>

      {/* ---------------- body hologram */}
      <g className="ov-body">
        <circle cx={PATCH_C.x} cy={PATCH_C.y} r={300} fill={`url(#${id('halo')})`} className={live ? 'animate-breathing' : undefined} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        <path d={BODY_OUTLINE} fill={`url(#${id('fill')})`} />
        <g clipPath={`url(#${id('body')})`}>
          {HATCH.map((y) => (
            <line key={y} x1={VB.x} x2={VB.x + VB.w} y1={y} y2={y} stroke="#CFEBE5" strokeOpacity={0.07} strokeWidth={1.5} />
          ))}
        </g>
        {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
          [...parts.common, ...parts.left, ...parts.right].map((d, i) =>
            slug === 'lower-back' ? (
              <g key={`${slug}-${i}`}>
                <path d={d} fill={heat} opacity={0.5} filter={`url(#${id('soft')})`} />
                <path d={d} fill={heat} fillOpacity={0.42} stroke={heat} strokeWidth={2} style={{ transition: 'fill 600ms ease, stroke 600ms ease' }} />
              </g>
            ) : (
              <path key={`${slug}-${i}`} d={d} fill="none" stroke={MINT} strokeOpacity={slug === 'hair' ? 0.18 : 0.32} strokeWidth={1.4} />
            )
          )
        )}
        <path d={BODY_OUTLINE} fill="none" stroke="#CFEBE5" strokeOpacity={0.85} strokeWidth={2.2} filter={`url(#${id('glow')})`} />
        <line x1={SPINE_X} x2={SPINE_X} y1={300} y2={640} stroke={MINT} strokeOpacity={0.35} strokeWidth={1.5} />
        {Array.from({ length: 16 }, (_, i) => (
          <circle key={i} cx={SPINE_X} cy={306 + i * 21} r={i >= 11 ? 5 : 3.5} fill={i >= 11 ? heat : '#CFEBE5'} fillOpacity={i >= 11 ? 1 : 0.7} filter={i >= 11 ? `url(#${id('glow')})` : undefined} />
        ))}
        {live && (
          <g clipPath={`url(#${id('body')})`}>
            <rect x={VB.x} width={VB.w} height={140} fill={`url(#${id('scan')})`}>
              <animate attributeName="y" from={-60} to={1400} dur="6s" repeatCount="indefinite" />
            </rect>
          </g>
        )}
      </g>

      {/* ---------------- patch + lens */}
      <g className="ov-patch">
        <circle cx={PATCH_C.x} cy={PATCH_C.y} r={96} fill="none" stroke="#CFEBE5" strokeOpacity={0.7} strokeWidth={2} strokeDasharray="1.5 9" strokeLinecap="round" className="animate-[spin_40s_linear_infinite]" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        <circle cx={PATCH_C.x} cy={PATCH_C.y} r={78} fill="none" stroke="#CFEBE5" strokeOpacity={0.35} strokeWidth={1.2} />
        {[0, 90, 180, 270].map((a) => {
          const r0 = 102
          const r1 = 118
          return (
            <line
              key={a}
              x1={PATCH_C.x + r0 * Math.cos(rad(a))}
              y1={PATCH_C.y + r0 * Math.sin(rad(a))}
              x2={PATCH_C.x + r1 * Math.cos(rad(a))}
              y2={PATCH_C.y + r1 * Math.sin(rad(a))}
              stroke="#CFEBE5"
              strokeOpacity={0.7}
              strokeWidth={2}
            />
          )
        })}
        {live && (
          <circle cx={PATCH_C.x} cy={PATCH_C.y} r={78} fill="none" stroke="#CFEBE5" strokeWidth={2}>
            <animate attributeName="r" from={60} to={150} dur="2.6s" repeatCount="indefinite" />
            <animate attributeName="stroke-opacity" from={0.7} to={0} dur="2.6s" repeatCount="indefinite" />
          </circle>
        )}
        <rect x={PATCH.x} y={PATCH.y} width={PATCH.w} height={PATCH.h} rx={14} fill="#0B2A27" fillOpacity={0.85} stroke="#CFEBE5" strokeWidth={2.5} />
        {CHANNELS.map((ch, i) => {
          const [x, y] = electrodeOf(i)
          const sqi = per[ch]?.sqi
          const bad = typeof sqi === 'number' && sqi < 40
          return <circle key={ch} cx={x} cy={y} r={hover === i ? 8 : 5} fill={bad ? '#E07A70' : '#DDF6C4'} filter={`url(#${id('glow')})`} style={{ transition: 'r 200ms ease' }} />
        })}
      </g>

      {/* ---------------- channel read-outs */}
      {CHANNELS.map((ch, i) => {
        const right = i >= 6
        const ly = LABEL_Y0 + (i % 6) * LABEL_DY
        const bx = right ? BOX.right : BOX.left
        const edge = right ? bx - 14 : bx + LABEL_W + 14
        const [ex, ey] = electrodeOf(i)
        const elbow = right ? 1236 : 932
        const route = `M${ex} ${ey} L${elbow} ${ly} L${edge} ${ly}`
        const sqi = per[ch]?.sqi
        const cf = channelFeatures?.[ch]
        const on = hover === i
        const bad = typeof sqi === 'number' && sqi < 40
        return (
          <g
            key={ch}
            className="ov-channel"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            style={{ opacity: hover !== null && !on ? 0.3 : 1, transition: 'opacity 250ms ease' }}
          >
            <path className="ov-line" d={route} fill="none" stroke={on ? '#FFFFFF' : MINT} strokeOpacity={on ? 1 : 0.38} strokeWidth={on ? 2.4 : 1.3} />
            {live && (
              <circle r={3.5} fill="#DDF6C4" filter={`url(#${id('glow')})`}>
                <animateMotion dur="2.8s" begin={`${(i * 0.23).toFixed(2)}s`} repeatCount="indefinite" path={route} />
              </circle>
            )}
            <circle cx={edge} cy={ly} r={4} fill={on ? '#FFFFFF' : MINT} />
            <rect x={bx - 12} y={ly - 46} width={LABEL_W + 24} height={84} fill="transparent" />
            <text x={right ? bx : bx} y={ly - 10} fontSize={22} letterSpacing={2} fill={MINT} fillOpacity={0.75}>
              {ch}
            </text>
            <text x={bx + LABEL_W} y={ly - 4} fontSize={40} fontWeight={300} fill={bad ? '#F2B4AC' : '#FFFFFF'} textAnchor="end" className="tabular-nums">
              {typeof sqi === 'number' ? Math.round(sqi) : '—'}
            </text>
            <rect x={bx} y={ly + 12} width={LABEL_W} height={2} fill={MINT} fillOpacity={0.18} />
            <rect x={bx} y={ly + 12} width={(LABEL_W * Math.max(0, Math.min(100, sqi ?? 0))) / 100} height={2} fill={bad ? '#F2B4AC' : '#CFEBE5'} style={{ transition: 'width 700ms ease' }} />
            {on && (
              <text x={bx} y={ly + 40} fontSize={20} fill="#CFEBE5" className="tabular-nums">
                {cf ? `RMS ${f1(typeof cf.rms === 'number' ? cf.rms * 1000 : undefined)} µV · MDF ${f1(cf.mdf, 0)} Hz` : `信号质量 SQI · ${right ? '右' : '左'}竖脊肌`}
              </text>
            )}
          </g>
        )
      })}

      {/* ---------------- cursor crosshair */}
      {cursor && (
        <g pointerEvents="none">
          <line x1={VB.x} x2={VB.x + VB.w} y1={cursor[1]} y2={cursor[1]} stroke={MINT} strokeOpacity={0.3} strokeWidth={1} />
          <line y1={VB.y} y2={VB.y + VB.h} x1={cursor[0]} x2={cursor[0]} stroke={MINT} strokeOpacity={0.3} strokeWidth={1} />
          <circle cx={cursor[0]} cy={cursor[1]} r={12} fill="none" stroke="#FFFFFF" strokeWidth={1.5} />
          <text x={Math.min(cursor[0] + 22, VB.x + VB.w - 220)} y={Math.max(cursor[1] - 18, VB.y + 40)} fontSize={22} fill="#FFFFFF" letterSpacing={1}>
            {regionAt(cursor[1])}
          </text>
        </g>
      )}
    </svg>
  )
}
