'use client'
// Front-view body (react-native-body-highlighter, MIT — see bodyFront.ts) used as the overview's centre visual,
// drawn in the landing figure's line style: white silhouette, pale-teal muscle lines. The patch sits on the back at
// L4–L5, so from the front it is a ring around the waist — dashed half behind the body with the 12-electrode patch
// on it, solid half in front. The obliques are tinted by the current risk level.
// Anatomical convention: the subject's right is on the viewer's left.
import clsx from 'clsx'
import type { RiskLevel } from '@/lib/types'
import { BODY_MUSCLES, BODY_OUTLINE } from './bodyFront'

const VIEWBOX = '40 90 650 1265'
/** waist ring (body units); the torso spans x 264–464 at this height */
export const RING = { cx: 364, cy: 588, rx: 108, ry: 20 }
const PATCH = { w: 100, h: 28 }

const TINT: Record<RiskLevel, string> = { LOW: '#CFEBE5', MEDIUM: '#94D4C6', HIGH: '#E6C3BF' }
const RING_STROKE: Record<RiskLevel, string> = { LOW: '#50B9AF', MEDIUM: '#3E9E96', HIGH: '#B8625C' }

/** point on the waist ring at body x (back half when `back`) */
export function ringPoint(x: number, back = false): [number, number] {
  const t = Math.min(1, Math.abs(x - RING.cx) / RING.rx)
  return [x, RING.cy + (back ? -1 : 1) * RING.ry * Math.sqrt(1 - t * t)]
}

export default function BodyFigure({ level, live, className }: { level: RiskLevel | null; live?: boolean; className?: string }) {
  const tint = level ? TINT[level] : '#E3F1EE'
  const ring = level ? RING_STROKE[level] : '#94D4C6'
  const { cx, cy, rx, ry } = RING
  const px = cx - PATCH.w / 2
  const py = cy - ry - PATCH.h / 2
  const uid = `bf-${level ?? 'none'}`
  // lumbar vertebrae L1–L5 along the spine line above the ring (body units)
  const lumbar = [470, 496, 522, 548, 574]
  return (
    <svg viewBox={VIEWBOX} role="img" aria-label="人体正面示意，腰部环线表示背侧 L4–L5 贴片位置" className={clsx('h-auto w-full', className)}>
      <defs>
        {/* flat "volume": lit from the upper left, a cooler shade on the right flank */}
        <linearGradient id={`${uid}-shade`} x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E4F1EE" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor={ring} stopOpacity="0.55" />
          <stop offset="1" stopColor={ring} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          <path d={BODY_OUTLINE} />
        </clipPath>
      </defs>

      {/* lumbar glow behind the body, coloured by the risk level */}
      <ellipse cx={cx} cy={cy - 10} rx={230} ry={150} fill={`url(#${uid}-glow)`} style={{ transition: 'fill 400ms ease' }} />

      <path d={BODY_OUTLINE} fill="none" stroke="#DCEDE8" strokeWidth={6} strokeLinejoin="round" />
      <path d={BODY_OUTLINE} fill={`url(#${uid}-shade)`} />
      {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
        [...parts.left, ...parts.right, ...parts.common].map((d, i) => (
          <path
            key={`${slug}-${i}`}
            d={d}
            fill={slug === 'obliques' ? tint : slug === 'hair' ? '#CFEBE5' : 'none'}
            stroke="#CFEBE5"
            strokeWidth={2}
            style={{ transition: 'fill 400ms ease' }}
          />
        ))
      )}
      {/* a soft highlight down the centre line of the torso, clipped to the body */}
      <g clipPath={`url(#${uid}-clip)`}>
        <ellipse cx={cx - 20} cy={400} rx={70} ry={190} fill="#FFFFFF" opacity={0.9} />
        <ellipse cx={cx + 100} cy={520} rx={60} ry={200} fill="#CFEBE5" opacity={0.28} />
      </g>

      {/* spine centre line with the five lumbar vertebrae */}
      <path d={`M${cx} 300 V${cy - ry - 18}`} stroke="#B9DED6" strokeWidth={2.5} strokeDasharray="3 9" strokeLinecap="round" />
      {lumbar.map((y, i) => (
        <rect key={y} x={cx - 11} y={y - 7} width={22} height={14} rx={4} fill={i >= 3 ? ring : '#CFEBE5'} opacity={i >= 3 ? 0.85 : 1} style={{ transition: 'fill 400ms ease' }} />
      ))}

      {/* back half of the ring + the patch behind the body */}
      <path d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} fill="none" stroke={ring} strokeWidth={3} strokeDasharray="8 7" opacity={0.6} />
      <g opacity={0.95}>
        {/* flat lead running from the patch up over the right shoulder */}
        <path d={`M${px + PATCH.w} ${py + PATCH.h / 2} C${px + PATCH.w + 60} ${py - 40}, ${cx + 150} ${py - 160}, ${cx + 150} ${320}`} fill="none" stroke="#A6DB50" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
        <rect x={px - 2} y={py - 2} width={PATCH.w + 4} height={PATCH.h + 4} rx={10} fill="#FFFFFF" opacity={0.9} />
        <rect x={px} y={py} width={PATCH.w} height={PATCH.h} rx={8} fill="#A6DB50" />
        <rect x={px + 4} y={py + 4} width={PATCH.w - 8} height={PATCH.h - 8} rx={6} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1} />
        {[0, 1].flatMap((r) =>
          Array.from({ length: 6 }, (_, c) => {
            const i = r * 6 + c
            return (
              <g key={i} className={clsx(live && 'animate-pulse-dot')} style={live ? { animationDelay: `${i * 110}ms` } : undefined}>
                <circle cx={px + 13 + c * 14.8} cy={py + 9 + r * 10} r={3.2} fill="#FFFFFF" />
                <circle cx={px + 13 + c * 14.8} cy={py + 9 + r * 10} r={1.2} fill="#3E9E96" />
              </g>
            )
          })
        )}
        <rect x={cx - 6} y={py - 7} width={12} height={6} rx={2} fill="#FFFFFF" opacity={0.9} />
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
