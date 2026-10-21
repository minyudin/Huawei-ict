'use client'
// =============================================================================
// Tiny risk sparkline + stage bar for list rows. Fetches the session's risk timeline lazily (shared useApi cache,
// one request per session) and draws it as a 96×22 SVG: line = risk score, bar = low / medium / high segments.
// =============================================================================
import { api, asList } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import type { RiskTimelinePoint } from '@/lib/types'
import { C } from './palette'

const W = 96
const H = 22
const COLOR = { LOW: C.teal200, MEDIUM: C.teal, HIGH: C.risk } as const
const levelOf = (v: number) => (v > 60 ? 'HIGH' : v > 30 ? 'MEDIUM' : 'LOW')

export default function RiskSpark({ sessionId, enabled = true }: { sessionId: string; enabled?: boolean }) {
  const tl = useApi(() => (enabled ? api.sessions.riskTimeline(sessionId) : null), [sessionId, enabled])
  const ys = asList<RiskTimelinePoint>(tl.data)
    .map((p) => p.riskScore)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!enabled || tl.loading) return <span className="inline-block h-[22px] w-[96px] rounded-sm bg-rule/60" aria-hidden />
  if (ys.length < 2) return <span className="inline-block h-[22px] w-[96px] text-[11px] leading-[22px] text-ink-4">—</span>

  // ≤ 48 points keep the path light in long lists
  const step = Math.max(1, Math.ceil(ys.length / 48))
  const pts = ys.filter((_, i) => i % step === 0 || i === ys.length - 1)
  const x = (i: number) => (i / (pts.length - 1)) * W
  const y = (v: number) => H - 3 - (Math.max(0, Math.min(100, v)) / 100) * (H - 6)
  const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const peak = Math.max(...ys)
  const segW = W / pts.length

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block overflow-visible" role="img" aria-label={`风险曲线，峰值 ${Math.round(peak)}`}>
      {pts.map((v, i) => (
        <rect key={i} x={i * segW} y={H - 2} width={segW + 0.3} height={2} fill={COLOR[levelOf(v)]} />
      ))}
      <polyline points={line} fill="none" stroke={peak > 60 ? C.risk : C.teal} strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
