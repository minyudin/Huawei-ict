'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut, Menu, UserCircle2 } from 'lucide-react'
import Link from 'next/link'
import { api } from '@/lib/api'
import type { SystemHealth } from '@/lib/types'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { Dot } from '@/components/ui'
import SessionPicker from './SessionPicker'

const SERVICES: { key: keyof SystemHealth; label: string }[] = [
  { key: 'java', label: 'Java' },
  { key: 'mysql', label: 'MySQL' },
  { key: 'redis', label: 'Redis' },
  { key: 'pythonAi', label: 'AI' },
  { key: 'knowledge', label: 'RAG' }
]

export function stateColor(v?: string) {
  if (v === 'UP') return '#a6db50'
  if (v === 'DEGRADED') return '#f5b841'
  if (!v) return '#5b6669'
  return '#ff5c6c'
}

export default function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user, logout } = useAuth()
  const { sessionId } = useCurrentSession()
  const live = useLive()
  const router = useRouter()
  const [health, setHealth] = useState<Partial<SystemHealth> | null>(null)
  const [down, setDown] = useState(false)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const h = await api.system.health()
        if (alive) {
          setHealth(h)
          setDown(false)
        }
      } catch {
        if (alive) {
          setHealth(null)
          setDown(true)
        }
      }
    }
    void poll()
    const t = window.setInterval(poll, 15000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])

  useEffect(() => {
    const h = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const wsColor = live.state === 'open' ? '#a6db50' : live.state === 'reconnecting' || live.state === 'connecting' ? '#f5b841' : '#5b6669'

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-void/80 px-4 backdrop-blur-xl md:px-6 print:hidden">
      <button className="btn btn-ghost btn-sm lg:hidden" onClick={onMenu} aria-label="菜单">
        <Menu className="h-5 w-5" />
      </button>
      <SessionPicker />
      <div className="ml-auto flex items-center gap-4">
        <div className="hidden items-center gap-3 rounded-full border border-line bg-panel/70 px-3 py-1.5 md:flex" title="GET /system/health">
          {down ? (
            <span className="flex items-center gap-1.5 text-[11px] text-danger">
              <Dot color="#ff5c6c" /> 后端不可达
            </span>
          ) : (
            SERVICES.map((s) => (
              <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-dim">
                <Dot color={stateColor(health?.[s.key] as string | undefined)} />
                {s.label}
              </span>
            ))
          )}
          <span className="h-3 w-px bg-line" />
          <span className="flex items-center gap-1.5 text-[11px] text-dim" title={`WebSocket: ${live.state}`}>
            <Dot color={sessionId ? wsColor : '#5b6669'} pulse={live.state === 'open'} />
            WS
          </span>
        </div>
        <div className="relative" ref={menuRef}>
          <button className="btn btn-ghost !px-2" onClick={() => setMenu((m) => !m)}>
            <UserCircle2 className="h-5 w-5 text-teal" />
            <span className="hidden text-sm sm:inline">{user?.nickname || user?.username || '用户'}</span>
            {user?.role && <span className="badge border-line text-dim">{user.role}</span>}
          </button>
          {menu && (
            <div className="absolute right-0 mt-2 w-48 rounded-2xl border border-line bg-panel-2 p-1.5 shadow-2xl">
              <Link href="/profile" className="block rounded-xl px-3 py-2 text-sm hover:bg-white/5" onClick={() => setMenu(false)}>
                个人与健康档案
              </Link>
              <Link href="/devices" className="block rounded-xl px-3 py-2 text-sm hover:bg-white/5" onClick={() => setMenu(false)}>
                我的设备
              </Link>
              <button
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-danger/10"
                onClick={async () => {
                  await logout()
                  router.replace('/login')
                }}
              >
                <LogOut className="h-4 w-4" /> 退出登录
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
