'use client'
// =============================================================================
// Workspace state shared by the three-column shell:
//   • the "start monitoring" flow (left-rail button and home quick action share it): device → session →
//     start → simulation → open the session workspace;
//   • a version counter that refreshes the left session list after the session set changes.
// =============================================================================
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, errMsg } from '@/lib/api'
import { PATCH_CHANNELS } from '@/lib/channels'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'

export const QUICK_STEPS = ['准备虚拟设备', '创建会话', '启动会话', '启动模拟数据', '打开会话']

interface WorkspaceCtx {
  /** -1 = idle, otherwise index into QUICK_STEPS */
  quickStep: number
  quickError: string | null
  /** planned virtual duration in seconds; null = until stopped (default 1 h) */
  startQuick: (opts?: { plannedDurationSeconds?: number | null; subjectId?: string | null }) => Promise<void>
  sessionsVersion: number
  bumpSessions: () => void
}

const Ctx = createContext<WorkspaceCtx | null>(null)

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { user } = useAuth()
  const { setSessionId } = useCurrentSession()
  const [quickStep, setQuickStep] = useState(-1)
  const [quickError, setQuickError] = useState<string | null>(null)
  const [sessionsVersion, setVersion] = useState(0)

  const bumpSessions = useCallback(() => setVersion((v) => v + 1), [])

  const startQuick = useCallback(async (opts: { plannedDurationSeconds?: number | null; subjectId?: string | null } = {}) => {
    const plannedDurationSeconds = opts.plannedDurationSeconds === undefined ? 3600 : opts.plannedDurationSeconds
    if (!user || quickStep >= 0) return
    setQuickError(null)
    try {
      setQuickStep(0)
      setQuickStep(1)
      const created = await api.sessions.create({
        userId: user.userId,
        subjectId: opts.subjectId ?? null,
        deviceId: null,
        protocol: 'PROLONGED_SITTING',
        samplingRate: 1000,
        channels: PATCH_CHANNELS,
        sourceType: 'SIMULATION',
        remarks: '工作台 · 一键仿真监测',
        plannedDurationSeconds
      })
      setQuickStep(2)
      await api.sessions.start(created.sessionId)
      setQuickStep(3)
      await api.sessions.startSimulation(created.sessionId, { profile: 'PROLONGED_SITTING', timeScale: 20, startSecond: 0, seed: 42 })
      setQuickStep(4)
      setSessionId(created.sessionId)
      setVersion((v) => v + 1)
      router.push(`/s/${created.sessionId}`)
    } catch (e) {
      setQuickError(errMsg(e))
    } finally {
      setQuickStep(-1)
    }
  }, [user, quickStep, setSessionId, router])

  const value = useMemo(
    () => ({ quickStep, quickError, startQuick, sessionsVersion, bumpSessions }),
    [quickStep, quickError, startQuick, sessionsVersion, bumpSessions]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useWorkspace() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return ctx
}

// ---------------------------------------------------------------- small shared helpers
/** where a session opens: live view while it runs (or has not started), the report once it is over */
export function sessionHref(s: { sessionId: string | number; status?: string | null }) {
  const over = s.status === 'FINISHED' || s.status === 'CANCELLED' || s.status === 'ERROR'
  return over ? `/s/${s.sessionId}/report` : `/s/${s.sessionId}`
}

/** elapsed seconds as m:ss or h:mm:ss */
export function clock(sec?: number | null) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '—'
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** a duration in words: "1 小时 12 分" / "12 分 30 秒" */
export function spoken(sec?: number | null) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '—'
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h) return m ? `${h} 小时 ${m} 分` : `${h} 小时`
  if (m) return r && m < 10 ? `${m} 分 ${r} 秒` : `${m} 分钟`
  return `${r} 秒`
}

/** session ids are long snowflakes — show the last six digits */
export const shortId = (id: string | number | null | undefined) => (id ? `#${String(id).slice(-6)}` : '—')

export const PROTOCOL_LABEL: Record<string, string> = {
  PROLONGED_SITTING: '久坐监测'
}
export const protocolLabel = (p?: string | null) => (p ? PROTOCOL_LABEL[p] ?? p : '监测会话')

/** Display name: the user's title if renamed, otherwise the protocol label. */
export const sessionName = (s: { title?: string | null; protocol?: string | null }) => s.title?.trim() || protocolLabel(s.protocol)

export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export function timeOf(v?: string | number | null) {
  if (!v) return '—'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
