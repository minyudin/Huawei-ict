'use client'
// Instant navigation feedback. In dev (and for routes not yet prefetched) Next waits for the server's RSC payload
// before it can show loading.tsx, so a click looks frozen. We show the same centred spinner the moment an internal
// link is clicked (or startNav() is called before router.push) and drop it once the pathname changes.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Spinner } from './ui'

const EVENT = 'myoguard:nav'
const SHOW_DELAY = 80
const GIVE_UP = 15000

export function startNav(href: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: href }))
}

export function RouteSpinner() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-ink/45">
      <Spinner className="h-7 w-7 border-[2.5px] text-teal" />
      <span className="text-[13px]">加载中…</span>
    </div>
  )
}

function targetPath(href: string): string | null {
  try {
    const u = new URL(href, window.location.href)
    return u.origin === window.location.origin ? u.pathname : null
  } catch {
    return null
  }
}

export function useNavPending() {
  const pathname = usePathname()
  const [target, setTarget] = useState<string | null>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    setTarget(null)
    setShow(false)
  }, [pathname])

  useEffect(() => {
    const begin = (href: string) => {
      const p = targetPath(href)
      if (p && p !== window.location.pathname) setTarget(p)
    }
    // capture phase: next/link calls preventDefault in its own handler before a bubbling listener would run
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      begin(a.href)
    }
    const onNav = (e: Event) => begin((e as CustomEvent<string>).detail)
    document.addEventListener('click', onClick, true)
    window.addEventListener(EVENT, onNav)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener(EVENT, onNav)
    }
  }, [])

  useEffect(() => {
    if (!target) return
    const t1 = setTimeout(() => setShow(true), SHOW_DELAY)
    const t2 = setTimeout(() => setTarget(null), GIVE_UP)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [target])

  return Boolean(target) && show
}
