'use client'
// Front-view body (react-native-body-highlighter, MIT — see bodyFront.ts) used as the overview's centre visual,
// drawn in the landing figure's line style: white silhouette, pale-teal muscle lines. The patch sits on the back at
// L4–L5, so from the front it is a ring around the waist — dashed half behind the body with the 12-electrode patch
// on it, solid half in front. The obliques are tinted by the current risk level.
// Anatomical convention: the subject's right is on the viewer's left.
import clsx from 'clsx'
import type { RiskLevel } from '@/lib/types'
import { BODY_MUSCLES, BODY_OUTLINE } from './bodyFront'
import { C } from './palette'

const VIEWBOX = '40 90 650 1265'
/** waist ring (body units); the torso spans x 264–464 at this height */
export const RING = { cx: 364, cy: 588, rx: 108, ry: 20 }
const PATCH = { w: 100, h: 28 }

const TINT: Record<RiskLevel, string> = { LOW: C.teal200, MEDIUM: C.teal400, HIGH: '#E6C3BF' }
const RING_STROKE: Record<RiskLevel, string> = { LOW: C.teal, MEDIUM: C.teal600, HIGH: C.risk }

/** point on the waist ring at body x (back half when `back`) */
export function ringPoint(x: number, back = false): [number, number] {
  const t = Math.min(1, Math.abs(x - RING.cx) / RING.rx)
  return [x, RING.cy + (back ? -1 : 1) * RING.ry * Math.sqrt(1 - t * t)]
}

export default function BodyFigure({ level, live, className }: { level: RiskLevel | null; live?: boolean; className?: string }) {
  const tint = level ? TINT[level] : C.teal150
  const ring = level ? RING_STROKE[level] : C.teal400
  const { cx, cy, rx, ry } = RING
  const px = cx - PATCH.w / 2
  const py = cy - ry - PATCH.h / 2
  return (
    <svg viewBox={VIEWBOX} role="img" aria-label="人体正面示意，腰部环线表示背侧 L4–L5 贴片位置" className={clsx('h-auto w-full', className)}>
      <path d={BODY_OUTLINE} fill="none" stroke="#DCEDE8" strokeWidth={6} strokeLinejoin="round" />
      <path d={BODY_OUTLINE} fill={C.white} />
      {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
        [...parts.left, ...parts.right, ...parts.common].map((d, i) => (
          <path
            key={`${slug}-${i}`}
            d={d}
            fill={slug === 'obliques' ? tint : slug === 'hair' ? C.teal200 : C.white}
            stroke={C.teal200}
            strokeWidth={2}
            style={{ transition: 'fill 400ms ease' }}
          />
        ))
      )}

      {/* back half of the ring + the patch behind the body */}
      <path d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} fill="none" stroke={ring} strokeWidth={3} strokeDasharray="8 7" opacity={0.6} />
      <g opacity={0.9}>
        <rect x={px} y={py} width={PATCH.w} height={PATCH.h} rx={8} fill={C.lime} stroke={C.white} strokeWidth={3} />
        {[0, 1].flatMap((r) =>
          Array.from({ length: 6 }, (_, c) => (
            <circle key={`${r}-${c}`} cx={px + 13 + c * 14.8} cy={py + 9 + r * 10} r={3} fill={C.white} />
          ))
        )}
      </g>
      {/* front half */}
      {live && (
        <path
          d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`}
          fill="none"
          stroke={ring}
          strokeWidth={10}
          opacity={0.18}
          strokeLinecap="round"
          className="animate-pulse-dot"
        />
      )}
      <path d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`} fill="none" stroke={ring} strokeWidth={4.5} strokeLinecap="round" />
    </svg>
  )
}
