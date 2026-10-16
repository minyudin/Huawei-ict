'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, clearAuth, getToken, setToken, USER_KEY } from '@/lib/api'
import type { Role, UserBrief } from '@/lib/types'
import { clearApiCache } from '@/hooks/useApi'

interface AuthCtx {
  user: UserBrief | null
  token: string | null
  ready: boolean
  login: (username: string, password: string) => Promise<UserBrief>
  logout: () => Promise<void>
  hasRole: (...roles: Role[]) => boolean
  refresh: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

function readUser(): UserBrief | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as UserBrief) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserBrief | null>(null)
  const [token, setTok] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setTok(getToken())
    setUser(readUser())
    setReady(true)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.auth.login(username, password)
    setToken(res.token)
    window.localStorage.setItem(USER_KEY, JSON.stringify(res.user))
    setTok(res.token)
    clearApiCache()
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.auth.logout()
    } catch {
      /* token is cleared client-side anyway */
    }
    clearAuth()
    setTok(null)
    clearApiCache()
    setUser(null)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const me = await api.auth.me()
      if (me && me.userId) {
        setUser(me)
        window.localStorage.setItem(USER_KEY, JSON.stringify(me))
      }
    } catch {
      /* keep cached user if backend unreachable */
    }
  }, [])

  const hasRole = useCallback((...roles: Role[]) => !!user && roles.includes(user.role), [user])

  const value = useMemo(() => ({ user, token, ready, login, logout, hasRole, refresh }), [user, token, ready, login, logout, hasRole, refresh])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth must be used within AuthProvider')
  return c
}
