// =============================================================================
// SectionHeading — reference design: eyebrow (h3) + title (h2).
// GSAP (desktop >= 998px): fromTo { opacity 0, y -100 } -> { 1, 0 }, scrub 2,
// start 'top-=100px center', end 'center center'.
// =============================================================================
'use client'

import { useEffect, useRef } from 'react'
import { gsap } from './gsap'

interface SectionHeadingProps {
  eyebrow: string
  title: string
  variant?: 'light' | 'dark'
  className?: string
}

export default function SectionHeading({ eyebrow, title, variant = 'dark', className = '' }: SectionHeadingProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.matchMedia().add('(min-width: 998px)', () => {
        gsap.fromTo(
          el,
          { opacity: 0, y: -100 },
          {
            opacity: 1,
            y: 0,
            scrollTrigger: { trigger: el, scrub: 2, immediateRender: false, start: 'top-=100px center', end: 'center center' }
          }
        )
      })
    }, el)
    return () => ctx.revert()
  }, [])

  const tone = variant === 'light' ? 'text-white' : 'text-gray-dark'
  return (
    <div ref={ref} className={`max-w-[665px] ${tone} ${className}`}>
      <div>
        <h3 className="mb-2 text-md-1 font-normal lowercase 2xl:mb-4">{eyebrow}</h3>
        <h2 className="text-2xl font-medium">{title}</h2>
      </div>
    </div>
  )
}
