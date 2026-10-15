'use client'
// Global "current session": selected sessionId persisted in localStorage, its
// detail (polled), and ONE shared WebSocket for it (so ALERT overlays work on
// every page and the monitor keeps its waveform buffer across navigation).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { SessionDetail } from '@/lib/types'
import { useSessionSocket, type SessionSocket } from '@/hooks/useSessionSocket'
import { useAuth } from './AuthContext'

const KEY = 'myoguard.currentSessionId'

interface SessionCtx {
  sessionId: string | null
  session: SessionDetail | null
  sessionError: string | null
  setSessionId: (id: string | null) => void
  refreshSession: () => Promise<void>
}
const Ctx = createContext<SessionCtx | null>(null)
const LiveCtx = createContext<SessionSocket | null>(null)

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  const [sessionId, setId] = useState<string | null>(null)
  const [session, setSession] = useState<SessionDetail | null>(null)
  const [sessionError, setErr] = useState<string | null>(null)
  const idRef = useRef<string | null>(null)

  useEffect(() => {
    const v = window.localStorage.getItem(KEY)
    if (v) setId(v)
  }, [])

  const setSessionId = useCallback((id: string | null) => {
    setId(id)
    setSession(null)
    if (id) window.localStorage.setItem(KEY, id)
    else window.localStorage.removeItem(KEY)
  }, [])

  const refreshSession = useCallback(async () => {
    const id = idRef.current
    if (!id) return
    try {
      const d = await api.sessions.get(id)
      if (idRef.current === id) {
        setSession(d)
        setErr(null)
      }
    } catch (e) {
      if (idRef.current === id) setErr((e as Error).message)
    }
  }, [])

  useEffect(() => {
    idRef.current = sessionId
    if (!sessionId || !token) return
    void refreshSession()
    const t = window.setInterval(() => void refreshSession(), 5000)
    return () => window.clearInterval(t)
  }, [sessionId, token, refreshSession])

  const live = useSessionSocket(sessionId, { enabled: !!token && !!sessionId })

  // SESSION_STATUS push → patch detail immediately
  useEffect(() => {
    if (live.sessionStatus) {
      setSession((s) => (s && s.status !== live.sessionStatus ? { ...s, status: live.sessionStatus! } : s))
    }
  }, [live.sessionStatus])

  const value = useMemo(
    () => ({ sessionId, session, sessionError, setSessionId, refreshSession }),
    [sessionId, session, sessionError, setSessionId, refreshSession]
  )
  return (
    <Ctx.Provider value={value}>
      <LiveCtx.Provider value={live}>{children}</LiveCtx.Provider>
    </Ctx.Provider>
  )
}

/** Live WebSocket state of the current session (re-renders at ≤10 fps). */
export function useLive() {
  const c = useContext(LiveCtx)
  if (!c) throw new Error('useLive must be used within SessionProvider')
  return c
}

export function useCurrentSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCurrentSession must be used within SessionProvider')
  return c
}
