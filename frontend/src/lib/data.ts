import { api } from './api'
import type { AnalysisWindow, FatigueStage, FatigueTimelinePoint } from './types'

/** Load all analysis windows of a session (paged, capped). */
export async function fetchAllAnalysis(sessionId: string, maxPages = 20, pageSize = 500): Promise<AnalysisWindow[]> {
  const out: AnalysisWindow[] = []
  let page = 1
  let pages = 1
  do {
    const res = await api.sessions.analysis(sessionId, { page, pageSize })
    out.push(...(res?.records || []))
    pages = res?.pages || 1
    page++
  } while (page <= pages && page <= maxPages)
  return out.sort((a, b) => a.windowStartMs - b.windowStartMs)
}

export interface StageSegment {
  stage: FatigueStage
  start: number
  end: number
}
export function stageSegments(points: FatigueTimelinePoint[]): StageSegment[] {
  const pts = [...points].sort((a, b) => a.elapsedSecond - b.elapsedSecond)
  const segs: StageSegment[] = []
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const nextT = i + 1 < pts.length ? pts[i + 1].elapsedSecond : p.elapsedSecond + 1
    const last = segs[segs.length - 1]
    if (last && last.stage === p.stage) last.end = nextT
    else segs.push({ stage: p.stage, start: p.elapsedSecond, end: nextT })
  }
  return segs
}

/** Paper (InfoMat 2025) three-stage reference for prolonged sitting. */
export const PAPER_STAGES = [
  { name: 'Non-fatigue 非疲劳期', start: 0, end: 1600, color: '#50b9af' },
  { name: 'Fatigue accumulation 疲劳累积期', start: 1600, end: 3100, color: '#f5b841' },
  { name: 'Excessive fatigue 过度疲劳期', start: 3100, end: Infinity, color: '#ff5c6c' }
]
