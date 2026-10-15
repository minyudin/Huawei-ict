import type { FatigueStage, RiskLevel, SessionStatus } from './types'

export const DISCLAIMER = '本系统用于肌电疲劳监测与健康管理辅助，不作为临床诊断依据。'

export function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}
export function fmt(v: unknown, digits = 2, fallback = '—'): string {
  return isNum(v) ? v.toFixed(digits) : fallback
}
export function pct(v: unknown, digits = 1, fallback = '—'): string {
  return isNum(v) ? `${(v * 100).toFixed(digits)}%` : fallback
}
export function signedPct(v: unknown, digits = 1): string {
  if (!isNum(v)) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`
}
export function duration(sec: unknown): string {
  if (!isNum(sec)) return '—'
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const p = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`
}
export function minutes(sec: unknown): string {
  if (!isNum(sec)) return '—'
  return `${(sec / 60).toFixed(sec >= 600 ? 0 : 1)} min`
}
export function dateTime(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v))
  if (isNaN(d.getTime())) return String(v)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
export function timeOnly(v: unknown): string {
  const s = dateTime(v)
  return s.length > 11 ? s.slice(11) : s
}
export function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function riskLevelOf(score: unknown): RiskLevel | null {
  if (!isNum(score)) return null
  if (score <= 30) return 'LOW'
  if (score <= 60) return 'MEDIUM'
  return 'HIGH'
}

export const RISK_COLOR: Record<RiskLevel, string> = {
  LOW: '#a6db50',
  MEDIUM: '#f5b841',
  HIGH: '#ff5c6c'
}
export const RISK_TEXT: Record<RiskLevel, string> = { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险' }

export function riskColor(level?: string | null, score?: number | null): string {
  const lv = (level as RiskLevel) || riskLevelOf(score)
  return (lv && RISK_COLOR[lv as RiskLevel]) || '#7d8b90'
}

export const STATUS_TEXT: Record<SessionStatus, string> = {
  CREATED: '已创建',
  RUNNING: '监测中',
  PAUSED: '已暂停',
  FINISHED: '已结束',
  CANCELLED: '已取消',
  ERROR: '异常'
}
export const STATUS_COLOR: Record<string, string> = {
  CREATED: '#7d8b90',
  RUNNING: '#a6db50',
  PAUSED: '#f5b841',
  FINISHED: '#50b9af',
  CANCELLED: '#5b6669',
  ERROR: '#ff5c6c',
  ONLINE: '#a6db50',
  OFFLINE: '#5b6669',
  BUSY: '#f5b841'
}

export const STAGE_META: Record<FatigueStage, { text: string; color: string; paper: string }> = {
  NORMAL: { text: '正常', color: '#50b9af', paper: 'Non-fatigue' },
  STABLE: { text: '稳定', color: '#7fdca3', paper: 'Non-fatigue' },
  MILD_FATIGUE: { text: '轻度疲劳', color: '#d6e05a', paper: 'Fatigue accumulation' },
  FATIGUE_ACCUMULATION: { text: '疲劳累积', color: '#f5b841', paper: 'Fatigue threshold' },
  HIGH_RISK: { text: '高风险', color: '#ff5c6c', paper: 'Excessive / late fatigue' },
  RECOVERY: { text: '恢复', color: '#6aa9ff', paper: 'Recovery (post-intervention)' }
}

export const LABEL_TEXT: Record<string, string> = {
  NORMAL: '非疲劳 Normal',
  FATIGUE: '疲劳 Fatigue',
  MILD_FATIGUE: '轻度疲劳',
  SEVERE_FATIGUE: '重度疲劳'
}

export const RISK_FACTOR_TEXT: Record<string, string> = {
  FATIGUE_PROBABILITY: 'CNN 疲劳概率 P_fatigue',
  MULTI_PEAK_RATIO: '多峰事件比例 MPR',
  SITTING_DURATION: '连续久坐时长',
  BASELINE_DEVIATION: '个体基线偏离度'
}

/** Normalise a raw risk factor value into [0,1] following 统一基线 §5. */
export function normalizeFactor(name: string, value: number): number {
  switch (name) {
    case 'FATIGUE_PROBABILITY':
      return clamp01(value)
    case 'MULTI_PEAK_RATIO':
      return clamp01(value / 0.15)
    case 'SITTING_DURATION':
      return clamp01(value / 90)
    case 'BASELINE_DEVIATION':
      return clamp01(value)
    default:
      return value > 1 ? clamp01(value / 100) : clamp01(value)
  }
}
export function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

export const INTERVENTION_TYPES: Record<string, string> = {
  STAND_AND_STRETCH: '起身拉伸',
  STAND_UP: '站立活动',
  WALK: '步行放松',
  POSTURE_ADJUST: '调整坐姿',
  STRETCH: '腰背拉伸',
  REST: '休息',
  ELECTRODE_CHECK: '检查电极'
}

export const QUALITY_TEXT: Record<string, string> = {
  GOOD: '良好',
  FAIR: '一般',
  POOR: '较差',
  BAD: '异常',
  LOST: '脱落',
  NONE: '无'
}
export function qualityColor(level?: string | null, sqi?: number | null) {
  const l = (level || '').toUpperCase()
  if (l === 'GOOD') return '#a6db50'
  if (l === 'FAIR') return '#f5b841'
  if (l === 'POOR' || l === 'BAD' || l === 'LOST') return '#ff5c6c'
  if (isNum(sqi)) return sqi >= 80 ? '#a6db50' : sqi >= 40 ? '#f5b841' : '#ff5c6c'
  return '#7d8b90'
}
