// =============================================================================
// SiteHeader — reference design: fixed top bar
// (absolute from lg), logo + uppercase nav with the 3px hover underline,
// mobile hamburger panel, GSAP hide-on-scroll-down / show-on-scroll-up.
// Desktop: moving the mouse to the top edge after scrolling peeks the bar in as a fixed teal plate.
//
// MyoGuard changes: our logo; nav items have no mega-menus (so the reference's
// OUR SCIENCE / Company overlays are not included); the current page keeps the
// underline like the reference site does; "Login" is a capsule button.
// Fixes vs the clone: padding follows the content container (25px / 60px) so the
// logo and nav align with the hero text as on the reference site (the clone's px-10
// overrode the container padding); `after:linear` (not a Tailwind class) is
// `after:ease-linear`; the hamburger lines are white like the rest of the bar.
// =============================================================================
'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { gsap } from './gsap'
import { mainNav } from './data'

const LOGO = { src: '/brand/myoguard-logo-white.svg', width: 180, height: 75 }

// Inline so it wins over the bar's `lg:absolute` / `bg-none` utilities while peeking
const PEEK_STYLE = {
  position: 'fixed',
  borderRadius: '16px',
  background: 'rgba(44, 139, 130, 0.86)',
  backdropFilter: 'blur(14px) saturate(1.2)',
  boxShadow: '0 18px 40px -24px rgba(10, 40, 36, 0.6)',
  transition: 'none'
} as const

export default function SiteHeader() {
  const headerRef = useRef<HTMLElement>(null)
  const [mobileOpen, setMobileOpen] = useState(false)

  // GSAP hide-on-scroll-down / show-on-scroll-up; on desktop (where the bar is
  // absolute and scrolls away) touching the top edge peeks it in as a fixed bar
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    let lastY = window.scrollY
    let hidden = false
    let peek = false
    const endPeek = (instant = false) => {
      if (!peek) return
      peek = false
      const done = () => {
        for (const k of Object.keys(PEEK_STYLE)) el.style.removeProperty(k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()))
        gsap.set(el, { yPercent: hidden ? -150 : 0 })
      }
      if (instant) done()
      else gsap.to(el, { yPercent: -150, duration: 0.4, ease: 'power3.in', onComplete: () => { if (!peek) done() } })
    }
    const onScroll = () => {
      const y = window.scrollY
      const goingDown = y > lastY && y > 120
      if (peek) {
        if (y < 120) endPeek(true)
        else if (goingDown) endPeek()
      } else if (goingDown && !hidden) {
        hidden = true
        gsap.to(el, { yPercent: -150, duration: 0.5, ease: 'power3.out' })
      } else if (!goingDown && hidden) {
        hidden = false
        gsap.to(el, { yPercent: 0, duration: 0.5, ease: 'power3.out' })
      }
      lastY = y
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!desktop.matches || window.scrollY < 120) return
      if (!peek && e.clientY <= 12) {
        peek = true
        Object.assign(el.style, PEEK_STYLE)
        gsap.fromTo(el, { yPercent: -150 }, { yPercent: 0, duration: 0.5, ease: 'power3.out', overwrite: true })
      } else if (peek && e.clientY > el.getBoundingClientRect().bottom + 48) {
        endPeek()
      }
    }
    const onLeave = (e: MouseEvent) => { if (!e.relatedTarget && peek && e.clientY > 12) endPeek() }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    document.addEventListener('mouseout', onLeave)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseout', onLeave)
    }
  }, [])

  const navLinkClasses =
    'group cursor-pointer text-white text-base uppercase font-normal relative ' +
    'after:absolute after:transition-width after:duration-500 after:ease-linear ' +
    'after:bottom-[-10px] after:w-0 hover:after:left-0 hover:after:bg-white ' +
    'hover:after:w-full hover:after:h-[3px]'
  const activeClasses = 'after:left-0 after:w-full after:h-[3px] after:bg-white'
  const capsuleClasses =
    'inline-flex items-center rounded-full bg-white px-6 py-2 text-base font-normal uppercase text-ink ' +
    'transition-colors duration-500 hover:bg-white/80'

  return (
    <>
      <header
        ref={headerRef}
        className="header fixed left-0 right-0 top-4 z-50 flex h-[80px] w-full items-center justify-between bg-none px-[25px] transition-all duration-500 md:px-[60px] lg:absolute xl:container"
      >
        <div>
          <Link href="/" className="relative z-50 cursor-pointer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={LOGO.src}
              alt="MyoGuard"
              width={LOGO.width}
              height={LOGO.height}
              className="relative z-20 h-auto"
            />
          </Link>
        </div>

        {/* Desktop nav */}
        <div className="relative z-50 hidden lg:block">
          <nav role="navigation">
            <ul className="flex items-center justify-evenly gap-[15px] 2xl:gap-[40px]">
              {mainNav.map((item) =>
                item.capsule ? (
                  <li key={item.label}>
                    <Link href={item.href} className={capsuleClasses}>
                      {item.label}
                    </Link>
                  </li>
                ) : (
                  <li key={item.label} className={`${navLinkClasses} ${item.active ? activeClasses : ''}`}>
                    <Link href={item.href}>
                      <span>{item.label}</span>
                    </Link>
                  </li>
                )
              )}
            </ul>
          </nav>
        </div>

        {/* Mobile hamburger */}
        <div className="block lg:hidden">
          <button
            className="relative z-50 flex flex-col gap-1.5 text-white"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((o) => !o)}
          >
            <span className={`block h-0.5 w-7 bg-current transition-transform ${mobileOpen ? 'translate-y-2 rotate-45' : ''}`} />
            <span className={`block h-0.5 w-7 bg-current transition-opacity ${mobileOpen ? 'opacity-0' : ''}`} />
            <span className={`block h-0.5 w-7 bg-current transition-transform ${mobileOpen ? '-translate-y-2 -rotate-45' : ''}`} />
          </button>
        </div>
      </header>

      {/* Mobile panel */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex flex-col gap-2 overflow-y-auto bg-gradientMenu px-10 pb-12 pt-28 text-white lg:hidden">
          {mainNav.map((item) =>
            item.capsule ? (
              <div key={item.label} className="py-5">
                <Link href={item.href} className={capsuleClasses} onClick={() => setMobileOpen(false)}>
                  {item.label}
                </Link>
              </div>
            ) : (
              <div key={item.label} className="border-b border-green py-3">
                <Link href={item.href} className="text-2xl lowercase text-white" onClick={() => setMobileOpen(false)}>
                  {item.label}
                </Link>
              </div>
            )
          )}
        </div>
      )}
    </>
  )
}
