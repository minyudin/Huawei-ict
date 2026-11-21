// =============================================================================
// Testimonials slot (reference, pb-none pt-big) -> "Who It's For" scenarios + FAQ.
//
// Part 1 — scenarios. Markup / Swiper / GSAP from the reference design:
//   SectionHeading + grey cards (bg-gray p-8, 570px) in a free-mode Swiper (slidesPerView auto, spaceBetween 30,
//   mousewheel forceToAxis, mobile pagination); GSAP (998px+): cards fade in from y -100 and the slides arrive
//   from the upper left, scrubbed.
//   We have no real users yet, so instead of invented quotes each card describes a typical scenario and what
//   MyoGuard does in it: a flat persona avatar, the scenario, and a "typical day" risk strip (risk builds while
//   sitting, lime dots mark interventions after which it drops).
//   Fixes vs the source: GSAP selectors / triggers scoped to this section (the source used document-wide
//   '.testimonials' strings); the pagination element is resolved inside this swiper; the section clips the
//   slides that bleed to the right (swiper-full) instead of relying on html{overflow-x:hidden}.
//
// Part 2 — FAQ: big heading + subtitle over a heavy rule; on the left an illustration panel that follows the open
//   question (GeoIcon fades in and plays) and, on desktop, spans exactly the height of the list; on the right
//   numbered rows ("01.") with rules between them; one answer open at a time, height animated (grid-rows).
// =============================================================================
'use client'

import { useEffect, useRef, useState } from 'react'
import Swiper from 'swiper'
import { FreeMode, Mousewheel, Pagination } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'
import { gsap } from './gsap'
import SectionHeading from './SectionHeading'
import GeoIcon, { type GeoIconName } from './GeoIcon'

// risk bands stay inside the site palette: light teal -> teal -> deep teal (no warm accent)
const C = { lime: '#A6DB50', teal: '#50B9AF', tealSoft: '#94D4C6', tealDeep: '#2F7F78', white: '#FFFFFF' }

// ------------------------------------------------------------------ scenarios
type Persona = 'engineer' | 'student' | 'driver' | 'researcher'

interface Scenario {
  persona: Persona
  title: string
  tag: string
  text: string
  /** risk per hour-slot of a typical day, 0..1 */
  day: number[]
  /** slots right after an intervention (lime marker) */
  breaks: number[]
  caption: string
}

const SCENARIOS: Scenario[] = [
  {
    persona: 'engineer',
    title: 'Software engineer',
    tag: '9 h at the desk · deep focus',
    text: 'Deep focus hides the strain. When the risk score stays high over consecutive windows, MyoGuard prompts a stand-up-and-stretch break — and compares left and right lumbar symmetry before and after.',
    day: [0.2, 0.3, 0.45, 0.6, 0.75, 0.82, 0.4, 0.3, 0.45, 0.6, 0.72, 0.8, 0.35, 0.3, 0.5, 0.62],
    breaks: [6, 12],
    caption: 'a typical workday · risk'
  },
  {
    persona: 'student',
    title: 'Student',
    tag: 'exam season · long revision blocks',
    text: 'Long revision sessions with few breaks. Fatigue is judged against your own personal baseline rather than one fixed threshold, and the history reports show how your fatigue trend evolves over the weeks.',
    day: [0.25, 0.35, 0.5, 0.62, 0.7, 0.78, 0.85, 0.45, 0.35, 0.5, 0.66, 0.74, 0.4, 0.3, 0.42, 0.55],
    breaks: [7, 12],
    caption: 'a day of revision · risk'
  },
  {
    persona: 'driver',
    title: 'Professional driver',
    tag: 'fixed posture · no stops on demand',
    text: 'You cannot stand up whenever you like. The warning comes before discomfort does, so the break can be planned for the next rest stop instead of waiting for the pain to arrive.',
    day: [0.2, 0.32, 0.46, 0.58, 0.69, 0.42, 0.3, 0.4, 0.52, 0.64, 0.73, 0.38, 0.28, 0.4, 0.5, 0.6],
    breaks: [5, 11],
    caption: 'a day on the road · risk'
  },
  {
    persona: 'researcher',
    title: 'Researcher · physiotherapist',
    tag: 'studying sedentary fatigue',
    text: 'Replay recorded sessions at up to 50× speed, build datasets and run evaluations in the research center, and compare model versions side by side before an intervention study.',
    day: [0.1, 0.15, 0.2, 0.28, 0.35, 0.42, 0.5, 0.56, 0.62, 0.68, 0.73, 0.78, 0.82, 0.86, 0.9, 0.93],
    breaks: [],
    caption: 'a replayed 4000 s session · risk'
  }
]

/** flat persona avatar: white disc, teal figure, lime prop */
function PersonaIcon({ persona }: { persona: Persona }) {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden>
      <circle cx={32} cy={32} r={32} fill={C.white} />
      <circle cx={32} cy={24} r={9} fill={C.teal} />
      <path d="M16 50 a16 13 0 0 1 32 0 z" fill={C.teal} />
      {persona === 'engineer' && (
        <>
          <rect x={20} y={38} width={24} height={14} rx={2} fill={C.lime} />
          <rect x={16} y={52} width={32} height={3} rx={1.5} fill={C.lime} />
        </>
      )}
      {persona === 'student' && (
        <>
          <path d="M32 9 L48 15 L32 21 L16 15 Z" fill={C.lime} />
          <path d="M44 16 V23" stroke={C.lime} strokeWidth={2} strokeLinecap="round" />
        </>
      )}
      {persona === 'driver' && <circle cx={32} cy={46} r={10} fill="none" stroke={C.lime} strokeWidth={4} />}
      {persona === 'researcher' && (
        <>
          <circle cx={44} cy={42} r={7} fill="none" stroke={C.lime} strokeWidth={3.5} />
          <path d="M49 47 L55 53" stroke={C.lime} strokeWidth={4} strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

/** "typical day" strip: one bar per slot, colour by risk band, lime dot after an intervention */
function DayStrip({ s }: { s: Scenario }) {
  const color = (v: number) => (v >= 0.7 ? C.tealDeep : v >= 0.45 ? C.teal : C.tealSoft)
  return (
    <div>
      <div className="flex h-[56px] items-end gap-[5px]" aria-hidden>
        {s.day.map((v, i) => (
          <div key={i} className="relative flex-1">
            {s.breaks.includes(i) && (
              <span className="absolute -top-[14px] left-1/2 h-[8px] w-[8px] -translate-x-1/2 rounded-full bg-green" />
            )}
            <div className="w-full rounded-t-[3px]" style={{ height: `${12 + v * 36}px`, background: color(v) }} />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs font-normal text-gray-dark/70">
        <span>{s.caption}</span>
        {s.breaks.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="h-[8px] w-[8px] rounded-full bg-green" /> break prompted
          </span>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ FAQ
// Layout: big heading + right-aligned subtitle over a heavy rule; an illustration panel on the left that follows
// the open question (the matching GeoIcon fades in and plays, the previous one reverses out); numbered rows on the
// right with rules between them, each expanding its answer.
const FAQ: { q: string; a: string; icon: GeoIconName; label: string }[] = [
  {
    q: 'Is MyoGuard a medical device?',
    a: 'No. MyoGuard is a health-management and research prototype. It estimates muscle fatigue and suggests breaks; it does not diagnose or treat any disease. If back pain persists, please see a clinician.',
    icon: 'risk',
    label: 'not a medical device'
  },
  {
    q: 'Where and how is the patch worn?',
    a: 'On the lower back at the L4–L5 lumbar level, across both erector spinae muscles: CH1–CH6 on the left, CH7–CH12 on the right. Its hydrogel interface gels at body temperature, which keeps contact stable through long hours of sitting.',
    icon: 'monitor',
    label: '12-channel patch at L4–L5'
  },
  {
    q: 'How does it tell fatigue from normal activity?',
    a: 'Each channel is quality-gated first. The signal is then turned into time, frequency (5–10 Hz power spectral area) and wavelet views, and a multi-view fatigue model gives every window a fatigue probability. The 0–100 risk score also weighs sitting time, deviation from your personal baseline and the multi-peak ratio.',
    icon: 'analysis',
    label: 'three views, one decision'
  },
  {
    q: 'How accurate is it?',
    a: 'In the InfoMat 2025 study the classifier recognised the non-fatigue and fatigue states with 95% and 81.67% accuracy on its validation set. MyoGuard’s current models are trained on simulated data only; its own accuracy will be reported once real recordings are available.',
    icon: 'quality',
    label: '95% · 81.67% in the study'
  },
  {
    q: 'Where is my data stored?',
    a: 'Sessions and results are stored on the MyoGuard server and are only accessible after signing in. Research functions such as dataset building and model evaluation are limited to researcher and administrator roles.',
    icon: 'history',
    label: 'your sessions, signed in'
  },
  {
    q: 'Can I try it without the hardware?',
    a: 'Yes. Sign in with the demo account and start a simulated session: the built-in simulator streams 12-channel sEMG, a 4000-second sitting session can be simulated up to 1000× faster, and any finished session can be replayed at up to 50×.',
    icon: 'replay',
    label: 'simulated sessions, up to 1000×'
  }
]

const pad2 = (n: number) => String(n).padStart(2, '0')

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  // the panel keeps showing the last opened question when everything is collapsed
  const [shown, setShown] = useState(0)
  const toggle = (i: number) => {
    setOpen(open === i ? null : i)
    setShown(i)
  }

  return (
    <div id="faq" className="faq mt-big scroll-mt-24">
      {/* heading row over a heavy rule */}
      <div className="flex items-end justify-between gap-6 border-b-2 border-gray-dark pb-4">
        <h2 className="text-4xl font-medium leading-none text-teal lg:text-5xl">Questions, Answered</h2>
        <p className="hidden pb-1 text-md-1 font-normal text-gray-dark md:block">What people ask first</p>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_1.25fr] lg:gap-20">
        {/* illustration panel: follows the open question. On desktop it stretches with the grid row, so its top and
            bottom line up with the first row and the last rule of the list (and it grows as an answer opens);
            on phones it sits above the list at a fixed ratio. */}
        <div>
          <div className="relative aspect-[16/11] w-full overflow-hidden bg-[#E3F1EC] lg:aspect-auto lg:h-full lg:min-h-[320px]">
            {FAQ.map((item, i) => (
              <div
                key={item.q}
                aria-hidden={shown !== i}
                className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${
                  shown === i ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <GeoIcon name={item.icon} active={shown === i} className="aspect-square h-[82%] max-h-[480px] w-auto max-w-[90%]" />
              </div>
            ))}
            <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-6 pb-5 text-sm text-gray-dark">
              <span className="font-medium text-teal">
                {pad2(shown + 1)} / {pad2(FAQ.length)}
              </span>
              <span className="font-normal">{FAQ[shown].label}</span>
            </div>
          </div>
        </div>

        {/* numbered rows */}
        <div>
          {FAQ.map((item, i) => {
            const isOpen = open === i
            const id = `faq-answer-${i}`
            return (
              <div key={item.q} className="faq-row border-b-2 border-gray-dark">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={id}
                  onClick={() => toggle(i)}
                  className={`group flex w-full items-center gap-6 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                    i === 0 ? 'pb-6 pt-0' : 'py-6'
                  }`}
                >
                  {/* number column: 6.4 rem wide; with the 1.5 rem gap the question starts at 7.9 rem (answer indent) */}
                  <span
                    className={`w-[calc(6.4*var(--mg-rem))] shrink-0 text-2xl font-medium tabular-nums transition-colors duration-500 ${
                      isOpen ? 'text-teal' : 'text-gray-dark'
                    }`}
                  >
                    {pad2(i + 1)}.
                  </span>
                  <span className="flex-1 pl-0 text-lg font-medium text-gray-dark transition-spacing duration-500 group-hover:pl-2">
                    {item.q}
                  </span>
                  <span
                    aria-hidden
                    className={`relative h-[22px] w-[22px] shrink-0 transition-transform duration-500 ${isOpen ? 'rotate-45' : ''}`}
                  >
                    <span className="absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 bg-teal" />
                    <span className="absolute left-1/2 top-0 h-full w-[2px] -translate-x-1/2 bg-teal" />
                  </span>
                </button>
                <div
                  id={id}
                  role="region"
                  className={`grid transition-[grid-template-rows] duration-500 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                >
                  <div className="overflow-hidden">
                    <p className="max-w-[720px] pb-6 pl-[calc(7.9*var(--mg-rem))] text-md-2 font-normal text-gray-dark">{item.a}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
// ------------------------------------------------------------------ section
export default function WhoItsFor() {
  const secRef = useRef<HTMLElement>(null)
  const swiperEl = useRef<HTMLDivElement>(null)
  const pagerRef = useRef<HTMLDivElement>(null)
  const sliderWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!swiperEl.current) return
    const sw = new Swiper(swiperEl.current, {
      modules: [Pagination, FreeMode, Mousewheel],
      slidesPerView: 'auto',
      spaceBetween: 30,
      grabCursor: true,
      freeMode: { enabled: true, sticky: false },
      // horizontal gestures only: vertical wheel / trackpad scrolling keeps scrolling the page
      mousewheel: { forceToAxis: true, sensitivity: 1, releaseOnEdges: true },
      pagination: { el: pagerRef.current, clickable: true },
      speed: 600
    })
    return () => sw.destroy(true, true)
  }, [])

  useEffect(() => {
    const sec = secRef.current
    const wrap = sliderWrapRef.current
    if (!sec || !wrap) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.matchMedia().add('(min-width: 998px)', () => {
        gsap.fromTo(
          gsap.utils.toArray<HTMLElement>('.testimonials', wrap),
          { opacity: 0, y: -100 },
          {
            opacity: 1,
            y: 0,
            stagger: 0.1,
            scrollTrigger: { trigger: wrap, scrub: 2, start: 'top-=50px center', end: 'center center', immediateRender: false }
          }
        )
        gsap.fromTo(
          gsap.utils.toArray<HTMLElement>('.testimonials-slider', wrap),
          { opacity: 0, x: -100, y: -100 },
          {
            opacity: 1,
            x: 0,
            y: 0,
            stagger: 0.2,
            scrollTrigger: { trigger: wrap, scrub: 2, start: 'top-=100px center', end: 'center center', immediateRender: false }
          }
        )
        gsap.fromTo(
          gsap.utils.toArray<HTMLElement>('.faq-row', sec),
          { opacity: 0, y: 40 },
          {
            opacity: 1,
            y: 0,
            stagger: 0.08,
            scrollTrigger: { trigger: sec.querySelector('.faq'), scrub: 2, start: 'top 85%', end: 'top 45%', immediateRender: false }
          }
        )
      })
    }, sec)
    return () => ctx.revert()
  }, [])

  // overflow-x-clip (not overflow-hidden): clips the slides bleeding right without turning the section into a
  // scroll container (which would also capture wheel / sticky behaviour inside it)
  return (
    <section id="scenarios" ref={secRef} className="overflow-x-clip pb-small pt-big">
      <div className="container text-gray-dark">
        <SectionHeading eyebrow="built for long hours in the chair" title="Who It's For" />

        <section>
          <div ref={sliderWrapRef} className="relative mt-10">
            <div
              ref={swiperEl}
              className="swiper swiper-full pb-14 [--swiper-pagination-bullet-inactive-color:#666767] [--swiper-pagination-color:#50B9AF] lg:pb-0"
            >
              <div className="swiper-wrapper">
                {SCENARIOS.map((s) => (
                  <div key={s.persona} className="swiper-slide testimonials-slider h-auto !w-[85vw] !max-w-[570px] md:!w-[570px]">
                    <div className="testimonials h-full">
                      <div className="flex h-full flex-col bg-gray p-8 text-gray-dark">
                        <div className="flex items-center gap-4">
                          <PersonaIcon persona={s.persona} />
                          <div>
                            <h4 className="text-lg font-medium">{s.title}</h4>
                            <p className="mt-1 text-base font-light">{s.tag}</p>
                          </div>
                        </div>
                        <p className="mt-6 text-md-2 font-normal">{s.text}</p>
                        <div className="mt-auto pt-10">
                          <DayStrip s={s} />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div ref={pagerRef} className="testimonials-pagination mt-6 flex justify-center gap-2 lg:hidden" />
            </div>
          </div>
        </section>

        <Faq />
      </div>
    </section>
  )
}
