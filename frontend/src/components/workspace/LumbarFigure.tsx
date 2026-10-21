'use client'
// Atlas back view cropped to the lower trunk, the L4–L5 patch zone washed with a risk tint. Shares the overview's
// plate (decoded once per tab), so it paints instantly on the report and baseline pages.
import clsx from 'clsx'
import type { RiskLevel } from '@/lib/types'
import { C } from './palette'

const SRC = '/myoguard/body-back-calm.webp'
const IMG = { w: 780.9, h: 1335.5 }
/** lumbar zone in plate units (the patch sits on L4–L5) */
const ZONE = { cx: 390, cy: 512, rx: 74, ry: 46 }
const TINT: Record<RiskLevel, string> = { LOW: '#7CCBBE', MEDIUM: C.teal600, HIGH: '#C9746D' }

export default function LumbarFigure({ level, label, className }: { level: RiskLevel | null; label?: string; className?: string }) {
  const tint = level ? TINT[level] : C.teal400
  return (
    <figure className={clsx('relative select-none', className)}>
      <svg viewBox="200 250 380 470" role="img" aria-label={label ?? '腰部 L4–L5 贴片区域'} className="h-auto w-full">
        <defs>
          <radialGradient id="lumbar-tint">
            <stop offset="0%" stopColor={tint} stopOpacity={0.55} />
            <stop offset="70%" stopColor={tint} stopOpacity={0.18} />
            <stop offset="100%" stopColor={tint} stopOpacity={0} />
          </radialGradient>
          <linearGradient id="lumbar-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.72" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity={0} />
          </linearGradient>
          <mask id="lumbar-mask">
            <rect x={200} y={250} width={380} height={470} fill="url(#lumbar-fade)" />
          </mask>
        </defs>
        <g mask="url(#lumbar-mask)">
          <image href={SRC} x={0} y={0} width={IMG.w} height={IMG.h} preserveAspectRatio="xMidYMid meet" />
          <ellipse cx={ZONE.cx} cy={ZONE.cy} rx={ZONE.rx * 1.6} ry={ZONE.ry * 1.6} fill="url(#lumbar-tint)" style={{ transition: 'fill 400ms ease' }} />
          <rect x={ZONE.cx - 52} y={ZONE.cy - 17} width={104} height={34} rx={9} fill="none" stroke={tint} strokeWidth={2} strokeDasharray="5 4" />
        </g>
      </svg>
      {label && <figcaption className="mt-1 text-center text-[11px] text-ink-3">{label}</figcaption>}
    </figure>
  )
}
