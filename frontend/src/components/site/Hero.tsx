// =============================================================================
// Hero — reference design: full-viewport `bg-hero
// animate-gradient` panel with the triangles texture + three blurred bubbles,
// headline group + swiper-banner slider, GSAP timelines exactly as the source:
//
//   e.to(triangle, { opacity: 0, scale: 0.5 }).to(triangle, { opacity: 1, scale: 1.2 }).to(triangle, { opacity: 1, scale: 1 })
//   t.to(bubble1, { opacity: 0, scale: 0.5, x: -100 }).to(bubble1, { opacity: 1, scale: 1.2 })
//    .to(bubble2, { visibility: 'visible', opacity: 1 }).to(bubble1, { scale: 1, x: 0 }).to(bubble3, { opacity: 1 })
//   gsap.fromTo(textBlock, { opacity: 0, y: -100 }, { opacity: 1, y: 0, delay: 1 })
//   gsap.fromTo(slider,    { opacity: 0, x: -100 }, { opacity: 1, x: 0, delay: 1 })
//
// Fixes vs the source: the stray `pt-undefined pb-undefined` classes are gone;
// the pagination element is resolved inside this swiper (the source used a
// document-wide '.swiper-pagination' selector); the above-the-fold texture is
// loaded eagerly instead of lazily.
// =============================================================================
'use client'

import { useEffect, useRef } from 'react'
import Swiper from 'swiper'
import { Pagination } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'
import { gsap } from './gsap'
import ArrowButton from './ArrowButton'
import { hero } from './data'

export default function Hero() {
  const triangleRef = useRef<HTMLImageElement>(null)
  const bubble1Ref = useRef<HTMLImageElement>(null)
  const bubble2Ref = useRef<HTMLImageElement>(null)
  const bubble3Ref = useRef<HTMLImageElement>(null)
  const textBlockRef = useRef<HTMLDivElement>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const swiperEl = useRef<HTMLDivElement>(null)

  // swiper-banner: slidesPerView 1 with pagination; from 991px 'auto' + spaceBetween 50
  useEffect(() => {
    const el = swiperEl.current
    if (!el) return
    const sw = new Swiper(el, {
      modules: [Pagination],
      slidesPerView: 1,
      pagination: { el: el.querySelector<HTMLElement>('.swiper-pagination'), clickable: true },
      grabCursor: true,
      speed: 1200,
      breakpoints: { 991: { slidesPerView: 'auto', spaceBetween: 50 } }
    })
    return () => sw.destroy(true, true)
  }, [])

  useEffect(() => {
    const ctx = gsap.context(() => {
      const tlA = gsap.timeline()
      const tlB = gsap.timeline()

      if (triangleRef.current) {
        tlA
          .to(triangleRef.current, { opacity: 0, scale: 0.5 })
          .to(triangleRef.current, { opacity: 1, scale: 1.2 })
          .to(triangleRef.current, { opacity: 1, scale: 1 })
      }

      if (bubble1Ref.current && bubble2Ref.current && bubble3Ref.current) {
        tlB
          .to(bubble1Ref.current, { opacity: 0, scale: 0.5, x: -100 })
          .to(bubble1Ref.current, { opacity: 1, scale: 1.2 })
          .to(bubble2Ref.current, { visibility: 'visible', opacity: 1 })
          .to(bubble1Ref.current, { scale: 1, x: 0 })
          .to(bubble3Ref.current, { opacity: 1 })
      }

      if (textBlockRef.current) {
        gsap.fromTo(textBlockRef.current, { opacity: 0, y: -100 }, { opacity: 1, y: 0, delay: 1 })
      }
      if (sliderRef.current) {
        gsap.fromTo(sliderRef.current, { opacity: 0, x: -100 }, { opacity: 1, x: 0, delay: 1 })
      }
    })
    return () => ctx.revert()
  }, [])

  return (
    <section id="main-banner">
      <section>
        <div className="relative h-full min-h-screen w-full overflow-hidden animate-gradient bg-hero bg-cover bg-fixed bg-center pt-4 text-white lg:pt-0">
          <div ref={textBlockRef} className="container relative z-[30] flex h-full min-h-screen items-center justify-end">
            <div className="z-10 w-full pb-10 pt-40 xl:pb-40">
              <div>
                <h2 className="text-md-1 font-normal">{hero.eyebrow}</h2>
                <h1 className="mt-7 max-w-full text-3xl font-light capitalize sm:text-4xl lg:text-5xl">{hero.title}</h1>
                <div className="mt-8">
                  <div className="flex">
                    <ArrowButton href={hero.cta.href} variant="light">
                      {hero.cta.label}
                    </ArrowButton>
                  </div>
                </div>
              </div>
              <div ref={sliderRef} className="slider mt-20 w-full">
                <div ref={swiperEl} className="swiper swiper-white swiper-banner pb-14 lg:pb-0">
                  <div className="swiper-wrapper">
                    {hero.cards.map((card) => (
                      <div key={card.title} className="swiper-slide">
                        <div>
                          <div className="min-h-[150px]">
                            <h4 className="text-md-1 font-normal">{card.eyebrow}</h4>
                            <h3 className="mt-4 text-lg font-medium lg:max-w-full">{card.title}</h3>
                          </div>
                          <div className="mt-8 flex">
                            <ArrowButton href={card.href} variant="light">
                              know more
                            </ArrowButton>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="swiper-pagination" />
                </div>
              </div>
            </div>
          </div>

          {/* Triangles */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={triangleRef}
            alt=""
            aria-hidden
            width={500}
            height={500}
            className="absolute inset-0 h-full w-full object-cover"
            src="/site/bg/triangles.png"
          />

          {/* Bubble 1 — top-left, scales/moves via timeline */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={bubble1Ref}
            alt=""
            aria-hidden
            width={708}
            height={665}
            src="/site/bg/bolha1.png"
            className="absolute -left-[350px] -top-[20px] w-[700px] opacity-0 blur-sm 2xl:-left-[500px] 2xl:w-[850px]"
          />
          {/* Bubble 2 — small mid-right with animate-blink CSS keyframes */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={bubble2Ref}
            alt=""
            aria-hidden
            width={708}
            height={665}
            src="/site/bg/bolha1.png"
            className="invisible absolute bottom-1/2 right-[100px] w-[100px] animate-blink opacity-0 blur-sm xl:right-1/2"
          />
          {/* Bubble 3 — bottom-left with animate-breathing CSS keyframes */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={bubble3Ref}
            alt=""
            aria-hidden
            width={708}
            height={665}
            src="/site/bg/bolha1.png"
            className="absolute bottom-[50px] left-0 hidden w-[300px] animate-breathing opacity-0 lg:left-1/4 lg:block 2xl:bottom-[100px]"
          />

          {/* Bottom fade into the cream page (MyoGuard addition): the gradient, texture and bubbles dissolve into the
              next section instead of ending on a hard edge. Eased stops avoid a visible band; it sits above the
              background layers and below the text block (z-30), and stays below the card buttons. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[20] h-12 lg:h-[min(24vh,220px)]"
            style={{
              background:
                'linear-gradient(to bottom, rgba(244,242,235,0) 0%, rgba(244,242,235,0.06) 18%, rgba(244,242,235,0.2) 38%, rgba(244,242,235,0.45) 58%, rgba(244,242,235,0.75) 78%, #f4f2eb 100%)'
            }}
          />
        </div>
      </section>
    </section>
  )
}
