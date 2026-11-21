// =============================================================================
// Services & Technologies slot -> Functional Centers. Section markup and Swiper from
// reference design:
//
//   <section class="pt-small pb-small"><section>
//     <div class="bg-gradient-top-bottom"><div class="container pb-36 pt-12 text-gray-dark">
//       SectionHeading + intro (max 370px)
//       <div class="mt-small"><div class="swiper swiper-tabs swiper-full"> cards + prev / next </div></div>
//
//   Swiper: Navigation, slidesPerView 1.5 (3.5 from 991, 4 from 1280), speed 1200, grabCursor
//
// MyoGuard design — a deliberate staircase:
//   • the cards climb in runs of four (one desktop screen): each card sits one step (2 rem) higher than the one
//     before, the fifth starts again at the bottom — from monitoring up to research and model management;
//   • a dashed stair line runs under the cards: a tread under every card spanning the slide plus the Swiper gap,
//     and a riser up to the next card's level (or down three steps where a new run starts). Tread and riser live
//     inside each slide, so the line moves with the carousel;
//   • entrance: when the carousel enters the viewport (once, not scrubbed) the cards on screen drop into their
//     steps left to right with a slight bounce while the stair line draws itself; cards off screen are already
//     in place, and cards that come into view when paging drop in lightly.
//
// Fixes / upgrades vs the source:
//   • reference forced min-widths on the slides (lg 250px / xl 300px) that fight Swiper's computed widths (at 1280
//     a slide only gets ~215px, so slides overlapped); widths are left to Swiper, with a tighter gap on phones.
//   • the reference's reveal was scrubbed to the scroll position and staggered over all twelve slides by DOM order, so
//     slides paged into view later were left floating, half transparent; replaced by the entrance above.
//   • the slides overflow to the right edge (swiper-full); reference hid the resulting page-wide horizontal scroll
//     with html{overflow-x:hidden}, here the gradient band clips it.
//   • prev / next are real <button>s (focusable, aria labels via the A11y module), centred as a symmetric pair;
//     arrow keys page the carousel while it is in view (Keyboard module).
// =============================================================================
'use client'

import { useEffect, useRef } from 'react'
import Swiper from 'swiper'
import { A11y, Keyboard, Navigation } from 'swiper/modules'
import 'swiper/css'
import { gsap } from './gsap'
import SectionHeading from './SectionHeading'
import ServiceTab from './ServiceTab'
import { centers, centersHeading, centersIntro } from './centers'

/** one stair step, in reference rem units (28px at 1440, 32px from 2xl / on phones) */
const STEP = 2
const RUN = 4

const rem = (n: number) => `calc(${n} * var(--mg-rem))`

export default function Services() {
  const sectionRef = useRef<HTMLElement>(null)
  const swiperEl = useRef<HTMLDivElement>(null)
  const prevRef = useRef<HTMLButtonElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = swiperEl.current
    const sec = sectionRef.current
    if (!el || !sec) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const sw = new Swiper(el, {
      modules: [Navigation, Keyboard, A11y],
      navigation: { prevEl: prevRef.current, nextEl: nextRef.current },
      keyboard: { enabled: true, onlyInViewport: true },
      a11y: { prevSlideMessage: 'Previous center', nextSlideMessage: 'Next center' },
      spaceBetween: 40,
      slidesPerView: 1.5,
      grabCursor: true,
      speed: 1200,
      breakpoints: {
        640: { slidesPerView: 2.5, spaceBetween: 60 },
        991: { slidesPerView: 3.5, spaceBetween: 100 },
        1280: { slidesPerView: 4, spaceBetween: 100 }
      }
    })

    // indices of the slides currently (at least partly) on screen
    const visible = () => {
      const spv = typeof sw.params.slidesPerView === 'number' ? sw.params.slidesPerView : 1
      return Array.from({ length: Math.ceil(spv) }, (_, k) => sw.activeIndex + k).filter((i) => i < sw.slides.length)
    }
    const pick = (idx: number[], sel: string) =>
      idx.map((i) => sw.slides[i]?.querySelector<HTMLElement>(sel)).filter((x): x is HTMLElement => !!x)

    const ctx = gsap.context(() => {
      if (reduce) return
      const first = visible()
      const cards = pick(first, '.services-slide')
      const treads = pick(first, '.stair-tread')
      const risers = pick(first, '.stair-riser')
      gsap.set(cards, { opacity: 0, y: -60 })
      gsap.set(treads, { scaleX: 0, transformOrigin: '0% 50%' })
      gsap.set(risers, {
        scaleY: 0,
        transformOrigin: (_i: number, t: HTMLElement) => (t.classList.contains('up') ? '50% 100%' : '50% 0%')
      })
      gsap
        .timeline({ scrollTrigger: { trigger: el, start: 'top 82%', toggleActions: 'play none none none' } })
        .to(cards, { opacity: 1, y: 0, duration: 0.9, ease: 'back.out(1.4)', stagger: 0.12 }, 0)
        .to(treads, { scaleX: 1, duration: 0.5, ease: 'power2.out', stagger: 0.12 }, 0.35)
        .to(risers, { scaleY: 1, duration: 0.3, ease: 'power2.out', stagger: 0.12 }, 0.75)
    }, sec)

    // paging: cards that come into view drop in lightly
    let shown = new Set(visible())
    const onChange = () => {
      const now = visible()
      const fresh = now.filter((i) => !shown.has(i))
      shown = new Set(now)
      if (reduce || !fresh.length) return
      gsap.fromTo(
        pick(fresh, '.services-slide'),
        { y: -24, opacity: 0.4 },
        { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.08, overwrite: 'auto' }
      )
    }
    sw.on('slideChange', onChange)

    return () => {
      sw.off('slideChange', onChange)
      ctx.revert()
      sw.destroy(true, true)
    }
  }, [])

  return (
    <section id="centers" className="pb-small pt-small">
      <section ref={sectionRef}>
        <div className="h-full w-full overflow-hidden bg-gradient-top-bottom">
          <div className="container pb-36 pt-12 text-gray-dark">
            <div>
              <SectionHeading eyebrow={centersHeading.eyebrow} title={centersHeading.title} />
              <div className="mt-6">
                <p className="max-w-[370px] text-md-2 font-normal text-gray-dark">{centersIntro}</p>
              </div>
            </div>

            <div className="mt-small">
              <div ref={swiperEl} className="swiper swiper-tabs swiper-full centers-swiper">
                <div className="swiper-wrapper">
                  {centers.map((c, i) => {
                    const level = i % RUN // 0 = bottom step of a run, RUN - 1 = top step
                    const last = i === centers.length - 1
                    const riser = last ? null : level === RUN - 1 ? 'down' : 'up'
                    return (
                      <div key={c.id} className="swiper-slide">
                        <div style={{ paddingTop: rem((RUN - 1 - level) * STEP) }}>
                          <ServiceTab center={c} />
                          <div className="relative mt-6 h-0" aria-hidden>
                            <div
                              className="stair-tread absolute left-0 top-0 h-0 border-t-2 border-dashed border-white/80"
                              style={{ width: last ? '100%' : 'calc(100% + var(--stair-gap))' }}
                            />
                            {riser && (
                              <div
                                className={`stair-riser ${riser} absolute w-0 border-l-2 border-dashed border-white/80`}
                                style={{
                                  left: 'calc(100% + var(--stair-gap))',
                                  top: riser === 'up' ? rem(-STEP) : 0,
                                  height: rem(riser === 'up' ? STEP : (RUN - 1) * STEP)
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <button ref={prevRef} type="button" className="swiper-button-prev" aria-label="Previous center" />
                <button ref={nextRef} type="button" className="swiper-button-next" aria-label="Next center" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </section>
  )
}
