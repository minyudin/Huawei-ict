'use client'
// Front-view body (react-native-body-highlighter, MIT — see bodyFront.ts) used as the overview's centre visual.
// The patch sits on the back at L4–L5, so from the front it is shown as a band around the waist, clipped to the
// silhouette and tinted by the current risk level. Anatomical convention: the subject's right is on the viewer's left.
import { useId } from 'react'
import clsx from 'clsx'
import type { RiskLevel } from '@/lib/types'
import { BODY_MUSCLES, BODY_OUTLINE } from './bodyFront'

const VIEWBOX = '40 90 650 1265'
const BAND = { y: 586, h: 56 }
const BAND_FILL: Record<RiskLevel, string> = { LOW: '#94D4C6', MEDIUM: '#50B9AF', HIGH: '#B8625C' }

export default function BodyFigure({ level, live, className }: { level: RiskLevel | null; live?: boolean; className?: string }) {
  const clip = useId().replace(/:/g, '')
  const fill = level ? BAND_FILL[level] : '#CFEBE5'
  return (
    <svg viewBox={VIEWBOX} role="img" aria-label="人体正面示意，腰部环带表示背侧 L4–L5 贴片位置" className={clsx('h-auto w-full', className)}>
      <defs>
        <clipPath id={clip}>
          <path d={BODY_OUTLINE} />
        </clipPath>
      </defs>
      <path d={BODY_OUTLINE} fill="#EFECE5" />
      {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
        [...parts.left, ...parts.right, ...parts.common].map((d, i) => (
          <path key={`${slug}-${i}`} d={d} fill={slug === 'hair' ? '#D9D4C9' : '#E4E0D6'} stroke="#FBFAF7" strokeWidth={3} />
        ))
      )}
      <g clipPath={`url(#${clip})`}>
        <rect x={0} y={BAND.y} width={724} height={BAND.h} fill={fill} opacity={0.9} className={live ? 'animate-pulse-dot' : undefined} />
        <line x1={0} x2={724} y1={BAND.y} y2={BAND.y} stroke="#2F7F78" strokeWidth={2} strokeDasharray="6 6" opacity={0.5} />
        <line x1={0} x2={724} y1={BAND.y + BAND.h} y2={BAND.y + BAND.h} stroke="#2F7F78" strokeWidth={2} strokeDasharray="6 6" opacity={0.5} />
      </g>
      <line x1={364} x2={364} y1={BAND.y - 14} y2={BAND.y + BAND.h + 14} stroke="#FBFAF7" strokeWidth={3} />
    </svg>
  )
}

/** viewBox y of the band centre as a fraction of the figure height, for aligning side labels */
export const BAND_CENTER_RATIO = (BAND.y + BAND.h / 2 - 90) / 1265
