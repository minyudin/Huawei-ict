// Alert / intervention marks on a session's time axis (elapsed seconds), shared by the report and the replay.
// A risk event uses its own elapsedSecond when present; otherwise — and for interventions without a linked event —
// the nearest fatigue-timeline point by wall-clock time (simulated sessions run faster than real time, so
// wall-clock offsets cannot be used directly). An intervention linked to a risk event sits on that event.
import type { FatigueTimelinePoint, Intervention, RiskEvent } from '@/lib/types'
import type { RiskMarker } from './RiskChart'

export function buildMarkers(points: FatigueTimelinePoint[], events: RiskEvent[], interventions: Intervention[]): RiskMarker[] {
  const sorted = [...points].sort((a, b) => a.elapsedSecond - b.elapsedSecond)
  const nearestX = (ms: number) => {
    if (!sorted.length || !ms || Number.isNaN(ms)) return null
    let best = sorted[0]
    for (const p of sorted) if (Math.abs(p.timestamp - ms) < Math.abs(best.timestamp - ms)) best = p
    return best.elapsedSecond
  }
  const eventX = (e: RiskEvent) =>
    typeof e.elapsedSecond === 'number' ? e.elapsedSecond : nearestX(e.timestamp || Date.parse(e.createdAt || e.startTime || ''))

  const out: RiskMarker[] = []
  for (const e of events) {
    const x = eventX(e)
    if (x !== null) out.push({ x, kind: 'alert', high: (e.riskLevel || e.level) === 'HIGH', label: e.title || '风险提醒' })
  }
  for (const iv of interventions) {
    const ev = iv.riskEventId ? events.find((e) => String(e.riskEventId) === String(iv.riskEventId)) : undefined
    const x = ev ? eventX(ev) : nearestX(Date.parse(iv.createdAt || ''))
    if (x !== null) out.push({ x, kind: 'intervention', label: iv.title })
  }
  return out
}
