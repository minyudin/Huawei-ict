'use client'
// =============================================================================
// Workspace shell — left rail | centre | fixed AI assistant. One warm-white surface, HarmonyOS Sans SC, columns
// divided by hairlines only. From 1280px both side columns are fixed and there is no top bar at all; below that
// the rail becomes a drawer opened from a thin bar. The assistant is always a drawer: docked beside the content from
// 1280px (opened from a small floating icon, choice remembered), an overlay below that.
// Keeps the old shell's behaviour: auth guard with ?next=, profile refresh, shared session context, live alerts.
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Menu, MessageSquare, X } from 'lucide-react'
import { gsap } from 'gsap'
import { useAuth } from '@/context/AuthContext'
import { SessionProvider, useLive } from '@/context/SessionContext'
import type { LiveAlert } from '@/hooks/useSessionSocket'
import '@/styles/harmonyos.css'
import { WorkspaceProvider } from './context'
import LeftRail from './LeftRail'
import MobileTabBar from '@/components/workspace/MobileTabBar'
import AssistantColumn from './AssistantColumn'
import CommandPalette from './CommandPalette'
import Onboarding from './Onboarding'
import { RouteSpinner, useNavPending } from './NavPending'
import { warmArtwork } from '@/lib/assets'

const XL = '(min-width: 1280px)'
const ASSIST_KEY = 'myoguard.assistant'
const RAIL_KEY = 'myoguard.rail'

type NavHistory = { canGoBack: boolean; canGoForward: boolean }

/** back / forward arrows at the top left of the centre column; uses the Navigation API to grey out a dead end */
function HistoryArrows({ pathname }: { pathname: string }) {
  const router = useRouter()
  const [can, setCan] = useState<NavHistory>({ canGoBack: true, canGoForward: true })
  useEffect(() => {
    const nav = (window as unknown as { navigation?: NavHistory }).navigation
    setCan(nav ? { canGoBack: nav.canGoBack, canGoForward: nav.canGoForward } : { canGoBack: history.length > 1, canGoForward: true })
  }, [pathname])
  const btn =
    'flex h-7 w-7 items-center justify-center rounded-full text-ink/55 transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:pointer-events-none disabled:text-ink/20'
  return (
    <div className="absolute left-4 top-2.5 z-20 flex items-center gap-0.5 md:left-6 lg:top-4 print:hidden">
      <button type="button" onClick={() => router.back()} disabled={!can.canGoBack} aria-label="后退" title="后退" className={btn}>
        <ChevronLeft className="h-[18px] w-[18px]" />
      </button>
      <button type="button" onClick={() => router.forward()} disabled={!can.canGoForward} aria-label="前进" title="前进" className={btn}>
        <ChevronRight className="h-[18px] w-[18px]" />
      </button>
    </div>
  )
}

/** live alerts — quiet notes at the bottom left of the centre column, gone after 8 s */
function LiveAlertNotes({ folded }: { folded: boolean }) {
  const live = useLive()
  const seen = useRef<Set<string>>(new Set())
  const [items, setItems] = useState<LiveAlert[]>([])

  useEffect(() => {
    const fresh = live.alerts.filter((a) => !seen.current.has(a.id))
    if (!fresh.length) return
    fresh.forEach((a) => seen.current.add(a.id))
    setItems((x) => [...fresh, ...x].slice(0, 3))
    fresh.forEach((a) => window.setTimeout(() => setItems((x) => x.filter((i) => i.id !== a.id)), 8000))
  }, [live.alerts])

  if (!items.length) return null
  return (
    <div className={clsx('pointer-events-none fixed right-5 top-[72px] z-[60] flex w-[340px] max-w-[calc(100vw-2.5rem)] flex-col gap-2 print:hidden')}>
      {items.map((a) => {
        const high = a.level === 'HIGH'
        return (
          <div
            key={a.id}
            role="alert"
            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-rule bg-white px-4 py-3 shadow-[0_8px_24px_rgba(20,20,20,0.08)]"
          >
            <span className={clsx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', high ? 'bg-[#B8625C]' : 'bg-teal')} />
            <div className="min-w-0 flex-1">
              <p className={clsx('text-[14px] font-medium', high ? 'text-[#9E4A44]' : 'text-ink')}>{a.title}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink/55">{a.message}</p>
            </div>
            <button
              type="button"
              aria-label="关闭"
              onClick={() => setItems((x) => x.filter((i) => i.id !== a.id))}
              className="shrink-0 text-ink/30 transition-colors hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

export default function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { token, ready, refresh } = useAuth()
  const router = useRouter()
  const pathname = usePathname() || ''
  const [navOpen, setNavOpen] = useState(false)
  const navPending = useNavPending()
  const [assistOpen, setAssistOpen] = useState(false)
  const [folded, setFolded] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  // the overview is a single full-viewport instrument panel
  const wide = pathname === '/dashboard'

  useEffect(() => {
    if (ready && !token) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [ready, token, router, pathname])

  useEffect(() => {
    if (ready && token) void refresh()
  }, [ready, token, refresh])

  useEffect(() => {
    if (ready && token) warmArtwork()
  }, [ready, token])

  useEffect(() => {
    if (window.matchMedia(XL).matches && localStorage.getItem(ASSIST_KEY) === 'open') setAssistOpen(true)
  }, [])

  useEffect(() => {
    if (localStorage.getItem(RAIL_KEY) === 'folded') setFolded(true)
  }, [])

  const fold = (next: boolean) => {
    setFolded(next)
    localStorage.setItem(RAIL_KEY, next ? 'folded' : 'open')
  }

  const toggleAssist = (next: boolean) => {
    setAssistOpen(next)
    if (window.matchMedia(XL).matches) localStorage.setItem(ASSIST_KEY, next ? 'open' : 'closed')
  }

  // overlay drawers close on navigation; the docked assistant stays as the user left it
  useEffect(() => {
    setNavOpen(false)
    if (!window.matchMedia(XL).matches) setAssistOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!assistOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && toggleAssist(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistOpen])

  // calm entrance: blocks marked data-reveal rise in one after another
  useEffect(() => {
    const el = contentRef.current
    if (!el || !token || !el.querySelector('[data-reveal]') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from('[data-reveal]', { opacity: 0, y: 10, duration: 0.4, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' })
    }, el)
    return () => ctx.revert()
  }, [pathname, token])

  if (!ready || !token) {
    return <div className="font-hmos flex min-h-screen items-center justify-center bg-[#FBFAF7] text-[13px] text-ink/45">正在验证登录状态…</div>
  }

  return (
    <SessionProvider>
      <WorkspaceProvider>
        <div data-workspace className="font-hmos min-h-screen bg-[#FBFAF7] text-ink antialiased [color-scheme:light]">
          <LeftRail open={navOpen} onClose={() => setNavOpen(false)} folded={folded} onFold={fold} />
          {navOpen && <div className="fixed inset-0 z-40 bg-ink/15 lg:hidden" onClick={() => setNavOpen(false)} />}

          <AssistantColumn open={assistOpen} onClose={() => toggleAssist(false)} />
          {!assistOpen && (
            <button
              type="button"
              onClick={() => toggleAssist(true)}
              title="打开助手"
              aria-label="打开助手"
              className="fixed right-5 top-4 z-30 hidden h-10 w-10 items-center justify-center rounded-full border border-rule bg-white text-ink/60 shadow-[0_4px_14px_rgba(20,20,20,0.06)] transition-colors hover:border-teal hover:text-teal xl:flex print:hidden"
            >
              <MessageSquare className="h-[18px] w-[18px]" />
            </button>
          )}
          {assistOpen && <div className="fixed inset-0 z-40 bg-ink/15 xl:hidden" onClick={() => setAssistOpen(false)} />}

          <div className={clsx('transition-[padding] duration-300 ease-out print:!p-0', folded ? 'lg:pl-[68px]' : 'lg:pl-[260px]', assistOpen && 'xl:pr-[380px]')}>
            {/* thin bar only where a side column is a drawer */}
            <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-rule bg-[#FBFAF7]/90 px-5 backdrop-blur xl:hidden print:hidden">
              <button type="button" onClick={() => setNavOpen(true)} aria-label="打开导航" className="text-ink/55 hover:text-ink lg:hidden">
                <Menu className="h-5 w-5" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/myoguard-logo-color.svg" alt="MyoGuard" width={100} height={42} className="h-auto w-[100px] lg:hidden" />
              <button
                type="button"
                onClick={() => toggleAssist(true)}
                className="ml-auto flex items-center gap-1.5 rounded-full border border-[#DEDAD0] px-3 py-1.5 text-[13px] text-ink/70 transition-colors hover:border-ink/40 hover:text-ink"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                助手
              </button>
            </div>

            <main ref={contentRef} className={clsx('relative pb-20 print:p-0 lg:pb-0', wide ? 'px-4 py-4 md:px-6 xl:py-3' : 'px-6 py-10 md:px-12 lg:py-14')}>
              {!wide && <HistoryArrows pathname={pathname} />}
              <div className={clsx('mx-auto', wide ? 'max-w-[1680px]' : 'max-w-[880px]')}>
                {navPending && <RouteSpinner />}
                <div className={clsx(navPending && 'hidden')}>{children}</div>
              </div>
            </main>
          </div>

          <MobileTabBar />
          <LiveAlertNotes folded={folded} />
          <CommandPalette />
          <Onboarding />
        </div>
      </WorkspaceProvider>
    </SessionProvider>
  )
}
