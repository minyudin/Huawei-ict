// =============================================================================
// Promo slot (reference AntibodySeries, pt-small pb-small) -> the InfoMat 2025 paper MyoGuard is built on.
// Markup and GSAP from the reference design ("template 3" text-image block):
//
//   container flex flex-col items-center gap-[80px] lg:flex-row-reverse   (images left, text right)
//   text:  h2 text-2xl font-medium + paragraphs text-md-2 mt-6 + green "Learn more" button
//   image: bg-small-gradient overlay, lime V-line below
//
//   GSAP (matchMedia 998px+):
//     text   { x: 100 } -> { x: 0 }, scrub 2, start 'top-=100px center', end 'center center'
//     images (reference: one image from x -100) -> the five figures fly in from around the collage and assemble,
//            then the flat accents pop; same scrubbed range.
//
// MyoGuard design: an editorial collage of all five paper figures with an inverted-triangle silhouette — wide
// on top, narrowing to the large Figure 5 at the front near the bottom — over the lime V-line. Sizes vary
// (Figure 5 large portrait, Figures 1–3 medium landscape, Figure 4 a small portrait accent), positions are
// staggered and neighbours overlap slightly; every figure carries a cream cut-out border (flat, no shadow) so
// overlaps stay crisp. Flat accents: a lime outline frame offset behind Figure 5, a lime dot, a dot grid.
// Each figure is a FramedImage (image + the reference's bg-small-gradient overlay); hovering zooms it and brings it to
// the front; clicking (or Enter) opens it uncropped in the Lightbox, which pages through Figures 1–5.
// Images: Figures 1–5 of Zhang et al., InfoMat 2025 (open access, CC BY 4.0 — credited under the text).
// =============================================================================
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { gsap } from './gsap'
import Lightbox, { type LightboxItem } from './Lightbox'

const PAPER = {
  title: 'Built on InfoMat 2025 research',
  doi: 'https://doi.org/10.1002/inf2.70066',
  credit:
    'Figures 1–5: Zhang et al., “Flexible electromyography sensor with in situ gelation hydrogel for early diagnosis of lumbar spine diseases”, InfoMat 2025, CC BY 4.0.'
}

/** collage box: 100 units wide, BOX_H units high; positions below are in those units */
const BOX_H = 72

interface Figure {
  /** figure number in the paper (lightbox order) */
  n: number
  /** caption title (from the paper's figure caption) */
  title: string
  src: string
  alt: string
  /** top-left corner and width in collage units */
  x: number
  y: number
  w: number
  aspect: 'aspect-[3/2]' | 'aspect-[4/5]'
  z: 'z-[10]' | 'z-[20]' | 'z-[30]'
  /** where the figure flies in from (px) */
  from: { x: number; y: number }
  portrait?: boolean
}

// listed back to front (stacking order); each figure is overlapped by at most ~15% of its width
const FIGURES: Figure[] = [
  {
    n: 2,
    title: 'Characterization of the gelatin hydrogel and the in situ gelation hydrogel (G-P)',
    src: '/paper/infomat-2025-figure-2.png',
    alt: 'InfoMat 2025, Figure 2: characterization of the gelatin hydrogel and the in situ gelation hydrogel',
    x: 0, y: 4, w: 38, aspect: 'aspect-[3/2]', z: 'z-[10]', from: { x: -70, y: -40 }
  },
  {
    n: 3,
    title: 'Design and fabrication, mechanical and electrical properties, and EMG signal recording of the FES',
    src: '/paper/infomat-2025-figure-3.png',
    alt: 'InfoMat 2025, Figure 3: design, fabrication, mechanical and electrical properties and EMG recording of the flexible EMG sensor',
    x: 60, y: 7, w: 40, aspect: 'aspect-[3/2]', z: 'z-[10]', from: { x: 70, y: -40 }
  },
  {
    n: 4,
    title: 'Biocompatibility assessment of the in situ gelation hydrogel (G-P)',
    src: '/paper/infomat-2025-figure-4.png',
    alt: 'InfoMat 2025, Figure 4: biocompatibility assessment of the in situ gelation hydrogel',
    x: 34, y: 0, w: 24, aspect: 'aspect-[4/5]', z: 'z-[20]', from: { x: 0, y: -70 }, portrait: true
  },
  {
    n: 1,
    title: 'Schematic diagram of the flexible electromyography sensor (FES) under prolonged sitting',
    src: '/paper/infomat-2025-figure-1.png',
    alt: 'InfoMat 2025, Figure 1: schematic of the flexible EMG sensor monitoring lumbar EMG during prolonged sitting',
    x: 10, y: 36, w: 40, aspect: 'aspect-[3/2]', z: 'z-[20]', from: { x: -70, y: 50 }
  },
  {
    n: 5,
    title: 'Monitoring and analysis of lumbar fatigue EMG signals during prolonged sitting',
    src: '/paper/infomat-2025-figure-5.png',
    alt: 'InfoMat 2025, Figure 5: monitoring and analysis of lumbar fatigue EMG signals during prolonged sitting',
    x: 44, y: 27, w: 32, aspect: 'aspect-[4/5]', z: 'z-[30]', from: { x: 50, y: 70 }, portrait: true
  }
]

const place = (x: number, y: number, w: number) => ({ left: `${x}%`, top: `${(y / BOX_H) * 100}%`, width: `${w}%` })

/** lightbox order = paper order (Figure 1 -> 5) */
const ORDERED = [...FIGURES].sort((a, b) => a.n - b.n)
const LIGHTBOX_ITEMS: LightboxItem[] = ORDERED.map((f) => ({ src: f.src, alt: f.alt, label: `Figure ${f.n}`, title: f.title }))

/** image + the reference's bottom teal gradient (the "frame" of the original promo image), reusable; click to enlarge.
 *  Outer box: placement, stacking, cream cut-out border and the GSAP entrance (GSAP writes an inline transform
 *  there); inner box: the hover zoom, so the two transforms never override each other. */
function FramedImage({ f, onOpen }: { f: Figure; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Enlarge Figure ${f.n}: ${f.title}`}
      onClick={onOpen}
      className={`promo-figure group absolute block cursor-zoom-in p-0 ${f.aspect} ${f.z} ring-[5px] ring-cream hover:z-[40] focus-visible:z-[40] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[7px] focus-visible:outline-teal`}
      style={place(f.x, f.y, f.w)}
    >
      <div className="relative h-full w-full overflow-hidden transition-transform duration-500 ease-out group-hover:scale-[1.06]">
        <Image
          src={f.src}
          alt={f.alt}
          fill
          sizes="(min-width: 1536px) 240px, 190px"
          className={`object-cover ${f.portrait ? 'object-top' : 'object-center'}`}
        />
        <div className="absolute inset-0 bg-small-gradient" />
      </div>
    </button>
  )
}

export default function Promo() {
  const rootRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLDivElement>(null)
  const [viewing, setViewing] = useState<number | null>(null)
  const closeViewer = useCallback(() => setViewing(null), [])

  useEffect(() => {
    const root = rootRef.current
    const text = textRef.current
    const image = imageRef.current
    if (!root || !text || !image) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ctx = gsap.context(() => {
      gsap.matchMedia().add('(min-width: 998px)', () => {
        gsap.fromTo(
          text,
          { x: 100, opacity: 1 },
          {
            x: 0,
            opacity: 1,
            scrollTrigger: { trigger: root, scrub: 2, immediateRender: false, start: 'top-=100px center', end: 'center center' }
          }
        )
        const figures = gsap.utils.toArray<HTMLElement>('.promo-figure', image)
        const accents = gsap.utils.toArray<HTMLElement>('.promo-accent', image)
        const tl = gsap.timeline({ scrollTrigger: { trigger: root, scrub: 2, start: 'top center', end: 'center center' } })
        figures.forEach((fig, i) => {
          tl.fromTo(fig, { x: FIGURES[i].from.x, y: FIGURES[i].from.y }, { x: 0, y: 0, ease: 'power2.out' }, i * 0.12)
        })
        tl.fromTo(accents, { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, ease: 'back.out(2)', stagger: 0.08 }, 0.45)
      })
    }, root)

    return () => ctx.revert()
  }, [])

  return (
    <section id="paper" className="pb-small pt-small">
      <div ref={rootRef} className="container flex flex-col items-center gap-[80px] lg:flex-row-reverse">
        {/* Text */}
        <div ref={textRef} className="basis-1/2 text-gray-dark">
          <div className="max-w-[665px]">
            <h2 className="text-2xl font-medium">{PAPER.title}</h2>

            <div className="mt-6 space-y-4 text-md-2 font-normal text-gray-dark">
              <p>
                MyoGuard follows <strong className="font-medium">Zhang et al., InfoMat 2025</strong>: a flexible EMG
                sensor whose thermo-responsive hydrogel gels in situ at body temperature — 15× the adhesion of
                conventional electrodes, 40&nbsp;kΩ/cm² contact impedance at 10&nbsp;Hz and a 23.28&nbsp;dB
                signal-to-noise ratio, enough to capture the faint lumbar signals of prolonged sitting.
              </p>
              <p>
                We reproduce the paper&apos;s multi-view network — time, frequency and wavelet branches with multi-scale
                spatial attention — on MindSpore and extend it to a 12-channel patch, moving lumbar care from reactive
                treatment to proactive prevention.
              </p>
            </div>

            <div className="mt-10">
              <a
                href={PAPER.doi}
                target="_blank"
                rel="noopener noreferrer"
                className="group btn--arrow inline-flex items-center justify-center gap-2 border-none bg-green px-4 py-2 text-white transition-all duration-500"
              >
                Learn more
                <svg
                  className="h-[14px] !w-[11px] transition-transform duration-500 group-hover:translate-x-1"
                  viewBox="0 0 11 14"
                  fill="none"
                  stroke="white"
                  aria-hidden
                >
                  <path d="M0.5 1.80385L9.5 7L0.499999 12.1962L0.5 1.80385Z" />
                </svg>
              </a>
            </div>

            <p className="mt-8 text-xs font-normal text-gray-dark/60">{PAPER.credit}</p>
          </div>
        </div>

        {/* Collage of the five figures (inverted-triangle silhouette) over the lime V-line */}
        <div ref={imageRef} className="flex basis-1/2 items-center justify-center">
          <div className="relative aspect-[100/72] w-full max-w-[480px] 2xl:max-w-[600px]">
            <svg
              className="absolute -bottom-[50px] -left-[60px] z-0 w-[calc(100%+120px)]"
              viewBox="0 0 575 206"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
            >
              <path d="M57.2039 1.5L4.00004 1.49999L289.78 204.5L571 1.50003L513.996 1.50002" stroke="#A6DB50" strokeWidth="2" />
            </svg>

            {/* flat accents */}
            <div aria-hidden className="promo-accent absolute z-[5] aspect-square rounded-full bg-green" style={place(82, 44, 5)} />
            <svg aria-hidden viewBox="0 0 30 30" className="promo-accent absolute z-[5]" style={place(1, 40, 6)}>
              {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={5 + c * 10} cy={5 + r * 10} r={2.6} fill="#94D4C6" />))}
            </svg>
            {/* offset outline frame behind Figure 5: kept at the back so only its free right / bottom edges show */}
            <div aria-hidden className="promo-accent absolute z-[5] aspect-[4/5] border-2 border-green" style={place(48, 31, 32)} />

            {FIGURES.map((f) => (
              <FramedImage key={f.src} f={f} onOpen={() => setViewing(ORDERED.indexOf(f))} />
            ))}
          </div>
        </div>
      </div>

      <Lightbox
        items={LIGHTBOX_ITEMS}
        index={viewing}
        onClose={closeViewer}
        onChange={setViewing}
        anchor={rootRef}
        credit={PAPER.credit}
      />
    </section>
  )
}
