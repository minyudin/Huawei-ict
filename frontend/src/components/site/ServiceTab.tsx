// =============================================================================
// ServiceTab — one card of the Functional Centers carousel (reference ServiceTab): animated icon, step number and
// lowercase label. Display only — the card does not navigate anywhere (the reference's cards were links). The icon
// plays forward on enter and reverses on leave, like the reference's lottie (play / setDirection(-1)).
//
// The number + label block has a fixed height so every card has the same depth — the staircase line drawn
// under the cards (Services.tsx) relies on it.
// Upgrade vs the source: on touch devices (no hover) a card animates while it is mostly in view, so phones see
// the motion as well.
// =============================================================================
'use client'

import { useEffect, useRef, useState } from 'react'
import GeoIcon from './GeoIcon'
import type { Center } from './centers'

export default function ServiceTab({ center }: { center: Center }) {
  const [active, setActive] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = cardRef.current
    if (!el || !window.matchMedia('(hover: none)').matches) return
    const io = new IntersectionObserver(([entry]) => setActive(entry.intersectionRatio >= 0.6), {
      threshold: [0, 0.6, 1]
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div className="services-slide">
      <div className="group">
        <div
          ref={cardRef}
          className="service-class block"
          onMouseEnter={() => setActive(true)}
          onMouseLeave={() => setActive(false)}
        >
          <div>
            <div className="mx-auto mb-0 max-w-full transition-maxWidth duration-500">
              <div className="ml-0 w-fit lg:mx-auto">
                <GeoIcon name={center.icon} active={active} className="h-[200px] w-[200px] 2xl:h-[150px] 2xl:w-[150px]" />
              </div>
            </div>
            <div className="mt-1 h-[calc(5.2*var(--mg-rem))]">
              <span className="block text-sm font-normal text-gray-dark/60 transition-colors duration-500 group-hover:text-teal">
                {center.id}
              </span>
              <h2 className="mt-1 max-w-full text-lg font-medium transition-all duration-500 small:text-sm">
                {center.isNew && <span className="mr-1 text-sm uppercase text-teal">new&nbsp;-&nbsp;</span>}
                {center.label}
              </h2>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
