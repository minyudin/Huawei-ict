'use client'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { SessionProvider } from '@/context/SessionContext'
import { Disclaimer, Loading } from '@/components/ui'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import AlertOverlay from './AlertOverlay'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { token, ready, refresh } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (ready && !token) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [ready, token, router, pathname])

  useEffect(() => {
    if (ready && token) void refresh()
  }, [ready, token, refresh])

  if (!ready || !token) return <Loading text="正在验证登录状态…" className="min-h-screen" />

  return (
    <SessionProvider>
      <div className="min-h-screen bg-void bg-grid bg-[length:32px_32px]">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(80,185,175,0.10),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(166,219,80,0.06),transparent_50%)]" />
        <Sidebar open={open} onNavigate={() => setOpen(false)} />
        {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
        <div className="relative lg:pl-[248px]">
          <Topbar onMenu={() => setOpen(true)} />
          <main className="print-area mx-auto max-w-[1600px] px-4 py-6 md:px-8">{children}</main>
          <footer className="mx-auto max-w-[1600px] px-4 pb-8 md:px-8 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Disclaimer />
              <span className="text-[11px] text-dim">MyoGuard · Spring Boot + MindSpore + Huawei Cloud</span>
            </div>
          </footer>
        </div>
        <AlertOverlay />
      </div>
    </SessionProvider>
  )
}
