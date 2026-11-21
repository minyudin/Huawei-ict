'use client'
// =============================================================================
// Route transition overlay — a calm, SaaS-style "logo + loading" screen used after signing in.
//
//   • full-screen cream overlay: colour logo, a 2px progress bar (teal → lime) and one status line;
//   • progress follows real work: begin() when the request starts, step() at each checkpoint (credentials
//     verified, workspace requested), then finishOn(path) waits for the destination route to render;
//   • pages can report when their first screen of data is in: a page that calls useRouteReady(ready) keeps the
//     overlay up ("Loading your data…", 92%) until `ready` turns true, so the overlay ends exactly when the page
//     is usable. Pages that do not report finish as soon as they render;
//   • between checkpoints the bar trickles slowly towards the next one; it stays at least 450 ms (no flash on
//     fast connections), cancel() closes it at once (sign-in failed), and safety timeouts (route 15 s, data 6 s)
//     never leave it hanging;
//   • finish: the bar fills and the overlay fades out (300 ms);
//   • lives in the root Providers, so it survives the navigation from /login to the console; styled with the
//     global stylesheet (not the .mg-site scope) so it looks the same on every page.
// =============================================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

interface RouteTransitionApi {
  /** show the overlay with a first status line */
  begin: (label: string) => void
  /** advance to a checkpoint (0..1) with a new status line */
  step: (progress: number, label: string) => void
  /** complete once the pathname starts with `path` (or leaves the start page) and the page reported ready */
  finishOn: (path: string) => void
  /** close immediately */
  cancel: () => void
  /** a page announces it will report readiness; returns the release function (used by useRouteReady) */
  claim: () => () => void
  /** the page's first screen of data is in (used by useRouteReady) */
  signalReady: () => void
}

const Ctx = createContext<RouteTransitionApi | null>(null)

const MIN_VISIBLE = 450
const FADE = 300
const ROUTE_TIMEOUT = 15000
const READY_TIMEOUT = 6000

type Phase = 'idle' | 'routing' | 'arrived' | 'awaiting-ready'

/** grace period after arrival for pages that mount late (e.g. a shell that renders its page after a check) */
const CLAIM_GRACE = 200

export function RouteTransitionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false) // drives the opacity transition
  const [progress, setProgress] = useState(0)
  const [checkpoint, setCheckpoint] = useState(0)
  const [label, setLabel] = useState('')
  const startedAt = useRef(0)
  const phase = useRef<Phase>('idle')
  const waitFor = useRef<string | null>(null)
  const origin = useRef<string | null>(null) // pathname where the transition began
  const claims = useRef(0) // mounted pages that will report readiness
  const readyFlag = useRef(false)
  const timers = useRef<number[]>([])

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  const hide = useCallback((delay: number) => {
    clearTimers()
    phase.current = 'idle'
    waitFor.current = null
    timers.current.push(window.setTimeout(() => setShown(false), delay))
    timers.current.push(
      window.setTimeout(() => {
        setMounted(false)
        setProgress(0)
        setCheckpoint(0)
      }, delay + FADE)
    )
  }, [])

  const begin = useCallback((text: string) => {
    clearTimers()
    phase.current = 'idle'
    waitFor.current = null
    readyFlag.current = false
    origin.current = window.location.pathname
    startedAt.current = performance.now()
    setLabel(text)
    setProgress(0.04)
    setCheckpoint(0.3)
    setMounted(true)
    requestAnimationFrame(() => setShown(true))
  }, [])

  const step = useCallback((p: number, text: string) => {
    setCheckpoint(p)
    setProgress((prev) => Math.max(prev, p - 0.1))
    setLabel(text)
  }, [])

  const complete = useCallback(() => {
    setCheckpoint(1)
    setProgress(1)
    const remaining = Math.max(0, MIN_VISIBLE - (performance.now() - startedAt.current))
    hide(remaining + 250) // let the bar reach the end before fading
  }, [hide])

  const finishOn = useCallback(
    (path: string) => {
      phase.current = 'routing'
      waitFor.current = path
      timers.current.push(
        window.setTimeout(() => {
          if (phase.current !== 'idle') complete()
        }, ROUTE_TIMEOUT)
      )
    },
    [complete]
  )

  const cancel = useCallback(() => hide(0), [hide])

  const claim = useCallback(() => {
    claims.current += 1
    return () => {
      claims.current = Math.max(0, claims.current - 1)
    }
  }, [])

  const signalReady = useCallback(() => {
    readyFlag.current = true
    if (phase.current === 'awaiting-ready') complete()
  }, [complete])

  // the destination route has rendered (or we left the start page — the destination may redirect, e.g. by role).
  // The page's own effects (useRouteReady) run before this one, so claims / readyFlag are already up to date.
  useEffect(() => {
    if (phase.current !== 'routing' || !pathname) return
    const target = waitFor.current
    const arrived = (target && pathname.startsWith(target)) || (origin.current !== null && pathname !== origin.current)
    if (!arrived) return
    waitFor.current = null

    const awaitReady = () => {
      phase.current = 'awaiting-ready'
      step(0.92, 'Loading your data…')
      timers.current.push(
        window.setTimeout(() => {
          if (phase.current === 'awaiting-ready') complete()
        }, READY_TIMEOUT)
      )
    }

    if (readyFlag.current) complete()
    else if (claims.current > 0) awaitReady()
    else {
      // nobody claimed yet: give a late-mounting page a moment to register before finishing
      phase.current = 'arrived'
      timers.current.push(
        window.setTimeout(() => {
          if (phase.current !== 'arrived') return
          if (claims.current > 0 && !readyFlag.current) awaitReady()
          else complete()
        }, CLAIM_GRACE)
      )
    }
  }, [pathname, step, complete])

  // trickle towards the current checkpoint while waiting
  useEffect(() => {
    if (!mounted || checkpoint >= 1) return
    const t = window.setInterval(() => setProgress((p) => (p < checkpoint ? p + (checkpoint - p) * 0.12 : p)), 200)
    return () => window.clearInterval(t)
  }, [mounted, checkpoint])

  useEffect(() => () => clearTimers(), [])

  const api = useMemo(
    () => ({ begin, step, finishOn, cancel, claim, signalReady }),
    [begin, step, finishOn, cancel, claim, signalReady]
  )

  return (
    <Ctx.Provider value={api}>
      {children}
      {mounted && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-cream transition-opacity ease-out"
          style={{ opacity: shown ? 1 : 0, transitionDuration: `${FADE}ms` }}
        >
          <div className="flex w-[200px] flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/myoguard-logo-color.svg" alt="MyoGuard" width={200} height={84} className="h-auto w-[200px]" />
            <div className="mt-9 h-[2px] w-full overflow-hidden rounded-full bg-ink/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal to-lime transition-[width] duration-500 ease-out"
                style={{ width: `${Math.round(progress * 1000) / 10}%` }}
              />
            </div>
            <p className="mt-4 text-xs tracking-wide text-ink/50">{label}</p>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

export function useRouteTransition() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useRouteTransition must be used inside RouteTransitionProvider')
  return ctx
}

/**
 * Report from a page when its first screen of data is in. While a sign-in transition is running, the overlay
 * stays up until `ready` turns true (max 6 s), so it ends exactly when the page is usable. Outside a
 * transition the hook does nothing visible.
 */
export function useRouteReady(ready: boolean) {
  const ctx = useContext(Ctx)
  useEffect(() => ctx?.claim(), [ctx])
  useEffect(() => {
    if (ready) ctx?.signalReady()
  }, [ready, ctx])
}
