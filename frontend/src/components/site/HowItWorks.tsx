// =============================================================================
// How it works (reference News slot: bg-gradient teal band, white text) — about one screen high.
//
//   left:  full-body back view (react-native-body-highlighter, MIT — see bodyBack.ts) restyled flat for the
//          site: white silhouette, light-teal muscle lines, highlighted lumbar muscles, the 12-electrode patch at
//          L4–L5 (CH1–CH6 left, CH7–CH12 right) and five lime callouts explaining it;
//   right: the processing flow — Acquire → Signal Quality Guardian (SQI OK? / re-seat the patch) → Three Views
//          → Multi-view Fatigue Model → Risk Score → Intervene & Verify, closed by a loop back to Acquire.
//
// A data packet walks the flow step by step (every 2.4 s while the section is on screen; hovering a step pins
// it) and the body answers each step: pulse rings around the patch (acquire), electrodes blinking in sequence
// (signal quality), lumbar muscles lighting up (views), signal arcs (model), lumbar muscles darkening (risk)
// and a check badge (intervene & verify). Entrance: the body rises in, the patch is applied, callout lines draw
// and the flow steps slide in; leaving the section in either direction plays it back in reverse (exit), and
// coming back plays the entrance again.
// =============================================================================
'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap, ScrollTrigger } from './gsap'
import SectionHeading from './SectionHeading'
import { BODY_MUSCLES, BODY_OUTLINE } from './bodyBack'

const useIso = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const C = {
  lime: '#A6DB50',
  tealDeep: '#3E9E96',
  tealSoft: '#94D4C6',
  tealPale: '#CFEBE5',
  /** fatigue build-up: the lumbar muscles darken within the teal palette (no warm accent) */
  fatigue: '#2F7F78',
  white: '#FFFFFF'
}

// figure canvas (body viewBox is 724 0 724 1448; widened so callout labels fit on both sides).
// Vertical extent: the hair reaches up to y = 97 (above the outline's top at 166) and the feet end at 1351,
// so the canvas spans 75 .. 1370.
const VB = { x: 300, y: 75, w: 1570, h: 1295 }
const pctX = (x: number) => `${((x - VB.x) / VB.w) * 100}%`
const pctY = (y: number) => `${((y - VB.y) / VB.h) * 100}%`

// patch on the lumbar muscles at L4–L5 (lower-back region spans x 1022–1145, y 487–639; spine at x ≈ 1084)
const PATCH = { x: 1031, y: 556, w: 105, h: 60 }
const PATCH_C = { x: PATCH.x + PATCH.w / 2, y: PATCH.y + PATCH.h / 2 }
const ELECTRODE_X = [1043, 1057, 1071, 1096, 1110, 1124] // CH1–CH6 | CH7–CH12
const ELECTRODE_Y = [574, 598]
const LINE_END = { left: 740, right: 1430 }

interface Callout {
  id: string
  side: 'left' | 'right'
  title: string
  detail: string
  d: string
  anchor: [number, number]
  y: number
}

const CALLOUTS: Callout[] = [
  { id: 'patch', side: 'right', title: '12-channel flexible patch', detail: 'two rows of six electrodes', d: 'M1083.5 556 V470 H1430', anchor: [1083.5, 556], y: 470 },
  { id: 'left', side: 'left', title: 'Left erector spinae', detail: 'CH1 – CH6', d: 'M1057 598 H740', anchor: [1057, 598], y: 598 },
  { id: 'right', side: 'right', title: 'Right erector spinae', detail: 'CH7 – CH12', d: 'M1110 598 H1430', anchor: [1110, 598], y: 598 },
  { id: 'level', side: 'left', title: 'L4 – L5 lumbar level', detail: 'placement used in the InfoMat study', d: 'M1084 628 L1010 730 H740', anchor: [1084, 628], y: 730 },
  { id: 'gel', side: 'right', title: 'In situ gelation hydrogel', detail: 'gels at body temperature · 15× adhesion', d: 'M1132 612 L1200 730 H1430', anchor: [1132, 612], y: 730 }
]

const FLOW = [
  { title: 'Acquire', detail: '12-channel sEMG stream from the patch' },
  { title: 'Signal Quality Guardian', detail: 'filtering · per-channel SQI gating' },
  { title: 'Three Views', detail: 'time · frequency (5–10 Hz PSA) · wavelet' },
  { title: 'Multi-view Fatigue Model', detail: 'fatigue probability for every window' },
  { title: 'Risk Score 0 – 100', detail: 'sitting time · baseline deviation · multi-peak ratio' },
  { title: 'Intervene & Verify', detail: 'stand up · stretch · re-test' }
]
const QUALITY_STEP = 1 // the SQI decision sits after this step

// ------------------------------------------------------------------ body figure
function BodyFigure({ step }: { step: number }) {
  const lumbar = step === 4 ? C.fatigue : step === 2 ? C.lime : C.tealSoft
  return (
    <div className="relative">
      <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="how-body h-auto w-full" data-step={step} aria-hidden>
        <g className="how-figure">
          <path d={BODY_OUTLINE} fill={C.white} />
          {Object.entries(BODY_MUSCLES).map(([slug, parts]) =>
            [...parts.common, ...parts.left, ...parts.right].map((d, i) => (
              <path
                key={`${slug}-${i}`}
                d={d}
                className={slug === 'lower-back' ? 'how-lumbar' : undefined}
                fill={slug === 'lower-back' ? lumbar : slug === 'hair' ? C.tealSoft : C.white}
                stroke={C.tealPale}
                strokeWidth={2}
              />
            ))
          )}
          {/* vertebrae above the patch */}
          {Array.from({ length: 10 }, (_, i) => (
            <circle key={i} cx={1084} cy={332 + i * 22} r={3.5} fill={C.tealSoft} />
          ))}

          {/* the patch */}
          <g className="how-patch">
            <circle className="how-ring" cx={PATCH_C.x} cy={PATCH_C.y} r={62} fill="none" stroke={C.white} strokeWidth={3} />
            <circle className="how-ring" cx={PATCH_C.x} cy={PATCH_C.y} r={62} fill="none" stroke={C.white} strokeWidth={3} />
            <rect x={PATCH.x} y={PATCH.y} width={PATCH.w} height={PATCH.h} rx={14} fill={C.lime} stroke={C.white} strokeWidth={3} />
            {ELECTRODE_Y.flatMap((y, r) =>
              ELECTRODE_X.map((x, c) => (
                <circle
                  key={`${r}-${c}`}
                  className="how-electrode"
                  cx={x}
                  cy={y}
                  r={5}
                  fill={C.white}
                  style={{ '--i': r * 6 + c } as React.CSSProperties}
                />
              ))
            )}
            <g className="how-ok" style={{ opacity: step === 5 ? 1 : 0, transform: step === 5 ? 'scale(1)' : 'scale(0.4)' }}>
              <circle cx={PATCH.x + PATCH.w + 4} cy={PATCH.y - 4} r={20} fill={C.tealDeep} stroke={C.white} strokeWidth={3} />
              <path
                d={`M${PATCH.x + PATCH.w - 5} ${PATCH.y - 4} l6 6 l11 -12`}
                fill="none"
                stroke={C.white}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* signal arcs (to the model) */}
          {[26, 42, 58].map((r, i) => (
            <path
              key={r}
              className="how-arc"
              d={`M${PATCH.x + PATCH.w + 12} ${PATCH_C.y - r} A${r} ${r} 0 0 1 ${PATCH.x + PATCH.w + 12} ${PATCH_C.y + r}`}
              fill="none"
              stroke={C.white}
              strokeWidth={4}
              strokeLinecap="round"
              style={{ '--i': i } as React.CSSProperties}
            />
          ))}
        </g>

        {/* callout lines */}
        {CALLOUTS.map((c) => (
          <g key={c.id}>
            <path className="how-line" d={c.d} fill="none" stroke={C.lime} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            <circle className="how-anchor" cx={c.anchor[0]} cy={c.anchor[1]} r={9} fill={C.lime} stroke={C.white} strokeWidth={3} />
          </g>
        ))}
      </svg>

      {/* callout labels (desktop) */}
      {CALLOUTS.map((c) => (
        <div
          key={c.id}
          className={`how-label absolute hidden max-w-[22%] lg:block ${c.side === 'left' ? 'text-right' : 'text-left'}`}
          style={{
            left: pctX(c.side === 'left' ? LINE_END.left : LINE_END.right),
            top: pctY(c.y),
            transform: c.side === 'left' ? 'translate(calc(-100% - 10px), -50%)' : 'translate(10px, -50%)'
          }}
        >
          <p className="text-sm font-medium leading-tight text-white">{c.title}</p>
          <p className="mt-1 text-xs font-normal leading-snug text-white/75">{c.detail}</p>
        </div>
      ))}

      {/* callout list (mobile) */}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:hidden">
        {CALLOUTS.map((c) => (
          <li key={c.id} className="border-l-2 border-green pl-3">
            <p className="text-sm font-medium text-white">{c.title}</p>
            <p className="mt-1 text-xs text-white/75">{c.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ------------------------------------------------------------------ flow chart
function FlowChart({ step, onHover }: { step: number; onHover: (i: number | null) => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  const dotRef = useRef<HTMLSpanElement>(null)
  const prevStep = useRef(step)
  const [centers, setCenters] = useState<number[]>([])

  // node centres (relative to the list) for the connector, the loop bracket and the packet.
  // Measured from bounding rects, not offsetTop: the entrance tween leaves a transform on every .flow-item, which
  // makes each item the offsetParent of its node — offsetTop then collapsed to the same value for all nodes and
  // the connector / loop bracket got zero height. The entrance only moves items horizontally, so rects are safe.
  useIso(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const top = list.getBoundingClientRect().top
      const nodes = Array.from(list.querySelectorAll<HTMLElement>('[data-flow-node]'))
      setCenters(nodes.map((n) => {
        const r = n.getBoundingClientRect()
        return r.top - top + r.height / 2
      }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [])

  // packet: walks down the connector; after the last step it fades back to the top (closed loop)
  useIso(() => {
    const dot = dotRef.current
    if (!dot || !centers.length) return
    const top = centers[step] - 7
    const wrapped = prevStep.current === FLOW.length - 1 && step === 0
    prevStep.current = step
    gsap.killTweensOf(dot)
    if (wrapped) {
      gsap.timeline().to(dot, { opacity: 0, duration: 0.25 }).set(dot, { top }).to(dot, { opacity: 1, duration: 0.3 })
    } else {
      gsap.to(dot, { top, opacity: 1, duration: 0.8, ease: 'power2.inOut' })
    }
  }, [step, centers])

  const first = centers[0] ?? 0
  const last = centers[centers.length - 1] ?? 0

  return (
    <div ref={listRef} className="relative" onMouseLeave={() => onHover(null)}>
      {/* connector + packet + loop bracket — one layer, so the entrance / exit timeline fades them together.
          The layer always exists (the timeline is built before the first measurement); its content waits for it. */}
      <div aria-hidden className="flow-deco pointer-events-none absolute inset-0">
        {centers.length > 0 && (
          <>
          <span className="absolute left-[19px] w-0 border-l-2 border-white/40" style={{ top: first, height: last - first }} />
          {/* packet sits below the number circles (z-10): visible while it travels the connector, hidden behind the
              active circle when it arrives, so the step number stays readable */}
          <span
            ref={dotRef}
            aria-hidden
            className="absolute left-[13px] z-[5] h-[14px] w-[14px] rounded-full bg-white shadow-[0_0_0_5px_rgba(166,219,80,0.55)]"
            style={{ top: first - 7 }}
          />
          {/* closed loop: Intervene & Verify back to Acquire */}
          <span
            aria-hidden
            className="absolute right-0 w-[26px] rounded-r-2xl border-2 border-l-0 border-dashed border-green"
            style={{ top: first, height: last - first }}
          >
            <span className="absolute -left-[9px] -top-[7px] h-0 w-0 border-y-[6px] border-r-[9px] border-y-transparent border-r-green" />
            <span className="absolute -right-[46px] top-1/2 -translate-y-1/2 rotate-90 whitespace-nowrap text-xs uppercase tracking-[0.2em] text-green">
              closed loop
            </span>
          </span>
          </>
        )}
      </div>

      <ol className="relative space-y-3 pr-[44px]">
        {FLOW.map((n, i) => {
          const active = i === step
          return (
            <li key={n.title} className="flow-item">
              <div data-flow-node className="flex cursor-default items-center gap-4" onMouseEnter={() => onHover(i)}>
                <span
                  className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-medium transition-colors duration-500 ${
                    active ? 'border-white bg-white text-[#3E9E96]' : 'border-white/60 bg-teal text-white'
                  }`}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div
                  className={`flex-1 rounded-xl px-4 py-3 transition-colors duration-500 ${
                    active ? 'bg-white text-ink' : 'bg-white/10 text-white ring-1 ring-inset ring-white/30'
                  }`}
                >
                  <p className="text-md-1 font-medium">{n.title}</p>
                  <p className={`mt-1 text-xs font-normal ${active ? 'text-gray-dark' : 'text-white/75'}`}>{n.detail}</p>
                </div>
              </div>

              {i === QUALITY_STEP && (
                <div className="flow-item relative mt-3 flex items-center gap-3 pl-[9px]">
                  <span aria-hidden className="relative z-10 h-[22px] w-[22px] rotate-45 border-2 border-white bg-teal" />
                  <span className="text-xs font-medium uppercase tracking-[0.15em] text-white">SQI OK?</span>
                  <span className="text-xs text-white/75">yes ↓</span>
                  <span className="rounded-full border border-dashed border-green px-3 py-1 text-xs text-white">no → re-seat the patch</span>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------ section
export default function HowItWorks() {
  const secRef = useRef<HTMLElement>(null)
  const [step, setStep] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [started, setStarted] = useState(false)
  const [inView, setInView] = useState(false)
  const active = hover ?? step

  // entrance / exit: body rises in, patch is applied, callouts draw, flow slides in — then the cycle starts.
  // Leaving the section (scrolled past it, or back above it) plays the same timeline in reverse at 1.8x speed —
  // labels fade, lines retract, the patch lifts off, the body sinks away, the flow slides out — and resets the
  // cycle; entering again from either direction plays the entrance again.
  useEffect(() => {
    const sec = secRef.current
    if (!sec) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStarted(true)
      return
    }
    const ctx = gsap.context(() => {
      const lines = gsap.utils.toArray<SVGPathElement>('.how-line', sec)
      lines.forEach((l) => {
        const len = l.getTotalLength()
        gsap.set(l, { strokeDasharray: len, strokeDashoffset: len })
      })
      const tl = gsap
        .timeline({
          paused: true,
          onComplete: () => setStarted(true),
          onReverseComplete: () => setStep(0)
        })
        .from('.how-figure', { opacity: 0, y: 40, duration: 0.8, ease: 'power2.out' })
        .from('.how-patch', { opacity: 0, y: -60, scale: 1.25, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(1.6)' }, 0.45)
        .from('.how-anchor', { scale: 0, transformOrigin: '50% 50%', duration: 0.3, stagger: 0.08, ease: 'back.out(2)' }, 0.9)
        .to(lines, { strokeDashoffset: 0, duration: 0.6, stagger: 0.08, ease: 'power2.out' }, 1.0)
        .from('.how-label', { opacity: 0, duration: 0.4, stagger: 0.08 }, 1.3)
        .from('.flow-item', { opacity: 0, x: 40, duration: 0.5, stagger: 0.07, ease: 'power2.out' }, 0.3)
        .from('.flow-deco', { opacity: 0, duration: 0.5, ease: 'power1.out' }, 0.7)

      const enter = () => tl.timeScale(1).play()
      const exit = () => {
        setStarted(false)
        setHover(null)
        tl.timeScale(1.8).reverse()
      }
      ScrollTrigger.create({
        trigger: sec,
        start: 'top 65%',
        end: 'bottom 35%',
        onEnter: enter,
        onEnterBack: enter,
        onLeave: exit,
        onLeaveBack: exit
      })
    }, sec)
    return () => ctx.revert()
  }, [])

  // only cycle while the section is on screen
  useEffect(() => {
    const sec = secRef.current
    if (!sec) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 })
    io.observe(sec)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!started || !inView || hover !== null) return
    const t = window.setInterval(() => setStep((s) => (s + 1) % FLOW.length), 2400)
    return () => window.clearInterval(t)
  }, [started, inView, hover])

  return (
    <section id="how" ref={secRef} className="flex min-h-screen flex-col bg-gradient pb-[94px] pt-14 text-white">
      {/* heading stays near the top; the figure + flow are centred in the remaining height */}
      <div className="container flex flex-1 flex-col">
        <SectionHeading variant="light" eyebrow="how it works" title="From Patch to Prevention" />
        <div className="mt-12 flex flex-1 items-center">
          <div className="grid w-full items-center gap-14 lg:grid-cols-[1.15fr_1fr]">
            <BodyFigure step={active} />
            <FlowChart step={active} onHover={setHover} />
          </div>
        </div>
      </div>
    </section>
  )
}
