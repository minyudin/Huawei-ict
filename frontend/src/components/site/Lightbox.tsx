// =============================================================================
// Lightbox — full-screen viewer for figures (used by Promo; reusable by later sections).
//
//   • shows the whole, uncropped image with its caption and a counter; previous / next cycle through the items
//     (buttons or ← / →); × button, a click on the backdrop or Esc closes;
//   • rendered through a portal into the nearest `.mg-site` wrapper: fixed positioning would otherwise be trapped by
//     the GSAP-transformed ancestors of the thumbnails, while the wrapper keeps the reference's scoped styles working;
//   • locks page scrolling while open (html overflow + data-lenis-prevent so Lenis ignores wheel events on the
//     overlay); focus moves to the close button and returns to the thumbnail on close.
// =============================================================================
'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { gsap } from './gsap'

export interface LightboxItem {
  src: string
  alt: string
  /** caption label, e.g. "Figure 5" */
  label: string
  title: string
}

interface LightboxProps {
  items: LightboxItem[]
  /** index of the open item, null = closed */
  index: number | null
  onClose: () => void
  onChange: (index: number) => void
  /** element inside the page; the portal goes into its closest `.mg-site` ancestor */
  anchor: React.RefObject<HTMLElement>
  credit?: string
}

const useIso = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function Arrow({ dir }: { dir: 'prev' | 'next' }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d={dir === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function Lightbox({ items, index, onClose, onChange, anchor, credit }: LightboxProps) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const figureRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const open = index !== null

  useEffect(() => {
    setHost((anchor.current?.closest('.mg-site') as HTMLElement | null) ?? document.body)
  }, [anchor])

  // open / close: scroll lock and focus handling
  useEffect(() => {
    if (!open) return
    returnFocus.current = document.activeElement as HTMLElement | null
    const html = document.documentElement
    const previous = html.style.overflow
    html.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      html.style.overflow = previous
      returnFocus.current?.focus?.()
    }
  }, [open])

  // keyboard: Esc closes, arrows page
  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') onChange((index + 1) % items.length)
      else if (e.key === 'ArrowLeft') onChange((index - 1 + items.length) % items.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, items.length, onClose, onChange])

  // entrance: backdrop fades in, the figure settles
  useIso(() => {
    if (!open || !overlayRef.current || !figureRef.current) return
    gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' })
    gsap.fromTo(figureRef.current, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power2.out' })
  }, [open, host])

  // paging: the new image fades in
  useIso(() => {
    if (index === null || !imgRef.current) return
    gsap.fromTo(imgRef.current, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power1.out' })
  }, [index])

  if (index === null || !host) return null
  const item = items[index]
  const go = (d: number) => onChange((index + d + items.length) % items.length)

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.label}: ${item.title}`}
      data-lenis-prevent
      className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/90 px-4 py-6 md:px-16"
      onClick={onClose}
    >
      <button
        ref={closeRef}
        type="button"
        aria-label="Close"
        className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition-colors duration-300 hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:right-8 md:top-8"
        onClick={onClose}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </button>

      <div ref={figureRef} className="flex max-h-full max-w-full flex-col items-center" onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} key={item.src} src={item.src} alt={item.alt} className="h-auto max-h-[76vh] w-auto max-w-full bg-white object-contain" />

        <div className="mt-4 flex w-full items-start justify-between gap-6 text-white">
          <p className="text-md-1 font-normal">
            <span className="text-green">{item.label}</span> — {item.title}
          </p>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              aria-label="Previous figure"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 transition-colors duration-300 hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={() => go(-1)}
            >
              <Arrow dir="prev" />
            </button>
            <span className="num min-w-[3.2em] text-center text-sm text-white/70">
              {index + 1} / {items.length}
            </span>
            <button
              type="button"
              aria-label="Next figure"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 transition-colors duration-300 hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={() => go(1)}
            >
              <Arrow dir="next" />
            </button>
          </div>
        </div>
        {credit && <p className="mt-2 w-full text-xs font-normal text-white/50">{credit}</p>}
      </div>
    </div>,
    host
  )
}
