// =============================================================================
// GeoIcon — flat geometric hover animations for the Functional Centers cards (reference Lottie-style: 500x500
// canvas, lime / teal / sand palette, ~0.7 s). A paused GSAP timeline plays forward while the card is active and
// reverses when it is not (reference: lottie.play() / setDirection(-1)).
//
// Strictly flat: solid fills only (no gradients, shading, side faces or glass highlights) and no backdrop shape —
// each composition sits directly on the section background. Flat details enrich it: offset outlines, dot grids
// that ripple from the centre, badges, sparkles, staggered multi-phase motion (back-out easing, needle swings,
// path morphs, a marker travelling along a curve).
// =============================================================================
'use client'

import { useEffect, useRef } from 'react'
import { gsap } from './gsap'

const C = {
  lime: '#A6DB50',
  limeSoft: '#BDE385',
  limePale: '#DDF1BE',
  teal: '#50B9AF',
  tealDeep: '#3E9E96',
  tealSoft: '#94D4C6',
  tealPale: '#CFEBE5',
  sand: '#EDEDE3',
  sandDeep: '#E0E0D3',
  white: '#FFFFFF'
}

type Timeline = ReturnType<typeof gsap.timeline>
type Q = (selector: string) => Element[]

export type GeoIconName =
  | 'monitor'
  | 'quality'
  | 'analysis'
  | 'baseline'
  | 'timeline'
  | 'risk'
  | 'intervention'
  | 'history'
  | 'replay'
  | 'research'
  | 'models'
  | 'knowledge'

interface IconDef {
  shapes: React.ReactNode
  build: (tl: Timeline, q: Q) => void
}

// ------------------------------------------------------------------ shared pieces
/** 3 x 3 dot grid accent (ripples from the centre on hover) */
function DotGrid({ x, y, color = C.tealSoft }: { x: number; y: number; color?: string }) {
  return (
    <g className="grid">
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) => <circle key={`${r}-${c}`} cx={x + c * 18} cy={y + r * 18} r={4.5} fill={color} />)
      )}
    </g>
  )
}

/** four-point sparkle */
const star = (cx: number, cy: number, r: number) => {
  const k = r * 0.28
  return `M${cx} ${cy - r} L${cx + k} ${cy - k} L${cx + r} ${cy} L${cx + k} ${cy + k} L${cx} ${cy + r} L${cx - k} ${cy + k} L${cx - r} ${cy} L${cx - k} ${cy - k} Z`
}

/** flat rhombus (model layer) */
const rhombus = (y: number) => `M250 ${y - 58} L408 ${y} L250 ${y + 58} L92 ${y} Z`

function commonBuild(tl: Timeline, q: Q) {
  const dots = q('.grid circle')
  if (dots.length) {
    tl.fromTo(
      dots,
      { scale: 1, transformOrigin: '50% 50%' },
      { scale: 1.6, duration: 0.4, stagger: { each: 0.03, from: 'center' } },
      0.05
    )
  }
}

// ------------------------------------------------------------------ the twelve icons
const ICONS: Record<GeoIconName, IconDef> = {
  // 12-electrode patch: electrodes light up, pulse halos, the live-signal card streams
  monitor: {
    shapes: (
      <>
        <DotGrid x={92} y={92} />
        <circle className="r1" cx={250} cy={250} r={112} fill="none" stroke={C.tealSoft} strokeWidth={4} opacity={0} />
        <circle className="r2" cx={250} cy={250} r={112} fill="none" stroke={C.tealSoft} strokeWidth={3} opacity={0} />
        <g className="patch">
          <rect x={196} y={196} width={136} height={136} rx={34} fill="none" stroke={C.lime} strokeWidth={4} />
          <rect x={182} y={182} width={136} height={136} rx={34} fill={C.teal} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={`a${i}`} className="e" cx={202 + i * 19} cy={233} r={6.5} fill={C.white} />
          ))}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={`b${i}`} className="e" cx={211.5 + i * 19} cy={268} r={6.5} fill={C.white} />
          ))}
        </g>
        <g className="badge">
          <rect x={268} y={318} width={132} height={58} rx={29} fill={C.white} />
          <path
            className="wave"
            d="M286 347 H304 L312 332 L322 362 L332 326 L342 356 L350 347 H382"
            fill="none"
            stroke={C.teal}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={180}
            strokeDashoffset={81}
          />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.fromTo(q('.patch'), { rotation: -8, transformOrigin: '50% 50%' }, { rotation: 0, scale: 1.05 }, 0)
        .to(q('.e'), { fill: C.limePale, scale: 1.25, transformOrigin: '50% 50%', duration: 0.35, stagger: 0.035 }, 0.1)
        .fromTo(q('.r1'), { scale: 0.7, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1.2, opacity: 0.9 }, 0)
        .fromTo(q('.r2'), { scale: 0.7, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1.45, opacity: 0.45 }, 0.08)
        .fromTo(q('.badge'), { y: 10, scale: 0.9, transformOrigin: '50% 50%' }, { y: 0, scale: 1, ease: 'back.out(1.7)' }, 0.1)
        .fromTo(q('.wave'), { strokeDashoffset: 81 }, { strokeDashoffset: 0 }, 0.15)
    }
  },

  // SQI gauge: the value arc fills, the needle swings to "good", ticks light up, a check pops
  quality: {
    shapes: (
      <>
        <DotGrid x={92} y={96} color={C.limeSoft} />
        {Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI * (1 + i / 8)
          return (
            <line
              key={i}
              className="tick"
              x1={250 + 160 * Math.cos(a)}
              y1={300 + 160 * Math.sin(a)}
              x2={250 + 172 * Math.cos(a)}
              y2={300 + 172 * Math.sin(a)}
              stroke={C.tealSoft}
              strokeWidth={4}
              strokeLinecap="round"
            />
          )
        })}
        <path d="M120 300 A130 130 0 0 1 380 300" fill="none" stroke={C.sandDeep} strokeWidth={28} strokeLinecap="round" />
        <path
          className="val"
          d="M120 300 A130 130 0 0 1 380 300"
          fill="none"
          stroke={C.lime}
          strokeWidth={28}
          strokeLinecap="round"
          strokeDasharray={408.4}
          strokeDashoffset={245}
        />
        <path className="needle" d="M243 300 L257 300 L250 196 Z" fill={C.tealDeep} />
        <circle cx={250} cy={300} r={24} fill={C.teal} />
        <circle cx={250} cy={300} r={9} fill={C.white} />
        <g className="ok">
          <circle cx={362} cy={178} r={32} fill={C.teal} />
          <path d="M348 179 L358 189 L377 168" fill="none" stroke={C.white} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.fromTo(q('.val'), { strokeDashoffset: 245 }, { strokeDashoffset: 33 }, 0)
        .fromTo(q('.needle'), { rotation: -18, svgOrigin: '250 300' }, { rotation: 75, ease: 'back.out(1.4)' }, 0)
        .to(q('.tick'), { stroke: C.teal, duration: 0.3, stagger: 0.04 }, 0.05)
        .fromTo(q('.ok'), { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, ease: 'back.out(2)' }, 0.3)
    }
  },

  // three view cards (time / frequency / wavelet) converge; the fusion core swells and sparks
  analysis: {
    shapes: (
      <>
        {[
          [250, 128],
          [140, 330],
          [360, 330]
        ].map(([x, y], i) => (
          <line
            key={i}
            className="link"
            x1={x}
            y1={y}
            x2={250}
            y2={262}
            stroke={C.tealSoft}
            strokeWidth={4}
            strokeDasharray="6 9"
            strokeLinecap="round"
          />
        ))}
        <g className="v1">
          <rect x={204} y={82} width={92} height={92} rx={22} fill={C.teal} />
          <path d="M220 130 H234 L242 108 L254 150 L262 120 L270 130 H282" fill="none" stroke={C.white} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g className="v2">
          <rect x={94} y={284} width={92} height={92} rx={22} fill={C.lime} />
          <rect x={112} y={330} width={10} height={30} rx={5} fill={C.white} />
          <rect x={128} y={312} width={10} height={48} rx={5} fill={C.white} />
          <rect x={144} y={338} width={10} height={22} rx={5} fill={C.white} />
          <rect x={160} y={320} width={10} height={40} rx={5} fill={C.white} />
        </g>
        <g className="v3">
          <rect x={314} y={284} width={92} height={92} rx={22} fill={C.tealSoft} />
          <path d="M332 350 A28 28 0 0 1 388 350" fill="none" stroke={C.white} strokeWidth={6} strokeLinecap="round" />
          <path d="M346 350 A14 14 0 0 1 374 350" fill="none" stroke={C.white} strokeWidth={6} strokeLinecap="round" />
          <circle cx={360} cy={350} r={5} fill={C.white} />
        </g>
        <circle className="core" cx={250} cy={262} r={46} fill={C.limeSoft} />
        <circle className="ringd" cx={250} cy={262} r={30} fill="none" stroke={C.white} strokeWidth={5} strokeDasharray="14 10" strokeLinecap="round" />
        <path className="spark" d={star(250, 262, 20)} fill={C.white} opacity={0} />
      </>
    ),
    build: (tl, q) => {
      const toward = (cx: number, cy: number) => ({ x: (250 - cx) * 0.28, y: (262 - cy) * 0.28 })
      tl.to(q('.v1'), { ...toward(250, 128), scale: 0.92, transformOrigin: '50% 50%' }, 0)
        .to(q('.v2'), { ...toward(140, 330), scale: 0.92, transformOrigin: '50% 50%' }, 0)
        .to(q('.v3'), { ...toward(360, 330), scale: 0.92, transformOrigin: '50% 50%' }, 0)
        .to(q('.link'), { scale: 0.72, svgOrigin: '250 262' }, 0)
        .fromTo(q('.core'), { scale: 0.78, transformOrigin: '50% 50%' }, { scale: 1.12, fill: C.lime, ease: 'back.out(1.6)' }, 0.15)
        .to(q('.ringd'), { rotation: 120, svgOrigin: '250 262' }, 0)
        .fromTo(q('.spark'), { opacity: 0, scale: 0.4, rotation: -45, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, rotation: 0 }, 0.3)
    }
  },

  // a personal curve settles onto the dashed baseline, the tolerance band appears, the user badge pops
  baseline: {
    shapes: (
      <>
        <rect className="band" x={92} y={236} width={316} height={68} rx={34} fill={C.tealPale} opacity={0} />
        <line x1={92} y1={270} x2={408} y2={270} stroke={C.lime} strokeWidth={4} strokeDasharray="10 10" strokeLinecap="round" />
        <path className="curve" d="M100 300 C150 190 200 350 250 252 S350 168 400 262" fill="none" stroke={C.teal} strokeWidth={8} strokeLinecap="round" />
        {[
          [100, 300],
          [250, 252],
          [400, 262]
        ].map(([x, y], i) => (
          <circle key={i} className="pt" cx={x} cy={y} r={9} fill={C.white} stroke={C.teal} strokeWidth={5} />
        ))}
        <g className="who">
          <circle cx={136} cy={150} r={38} fill={C.white} />
          <circle cx={136} cy={140} r={12} fill={C.teal} />
          <path d="M114 172 a22 18 0 0 1 44 0 z" fill={C.teal} />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.curve'), { attr: { d: 'M100 282 C150 246 200 290 250 266 S350 248 400 272' } }, 0)
        .to(q('.pt'), { y: (i: number) => [-18, 14, 10][i], stagger: 0.04 }, 0)
        .fromTo(q('.band'), { opacity: 0, scaleY: 0.4, transformOrigin: '50% 50%' }, { opacity: 1, scaleY: 1 }, 0.1)
        .fromTo(q('.who'), { scale: 0.85, transformOrigin: '50% 50%' }, { scale: 1, ease: 'back.out(2)' }, 0.2)
    }
  },

  // fatigue area chart over three stages; a marker rides the curve, stage dots pop
  timeline: {
    shapes: (
      <>
        <DotGrid x={366} y={104} color={C.limeSoft} />
        <line x1={96} y1={352} x2={404} y2={352} stroke={C.sandDeep} strokeWidth={6} strokeLinecap="round" />
        <path className="area" d="M100 352 C170 346 210 328 250 300 S330 206 400 168 V352 Z" fill={C.tealSoft} />
        <line x1={200} y1={180} x2={200} y2={352} stroke={C.white} strokeWidth={4} strokeDasharray="6 8" />
        <line x1={310} y1={180} x2={310} y2={352} stroke={C.white} strokeWidth={4} strokeDasharray="6 8" />
        <path className="area" d="M100 352 C170 346 210 328 250 300 S330 206 400 168" fill="none" stroke={C.tealDeep} strokeWidth={6} strokeLinecap="round" />
        <circle className="st" cx={150} cy={352} r={11} fill={C.tealSoft} stroke={C.white} strokeWidth={4} />
        <circle className="st" cx={255} cy={352} r={11} fill={C.lime} stroke={C.white} strokeWidth={4} />
        <circle className="st" cx={357} cy={352} r={11} fill={C.tealDeep} stroke={C.white} strokeWidth={4} />
        <g className="mk">
          <circle cx={100} cy={352} r={22} fill={C.white} opacity={0.6} />
          <circle cx={100} cy={352} r={13} fill={C.white} stroke={C.teal} strokeWidth={5} />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.fromTo(q('.area'), { scaleY: 0.9, transformOrigin: '50% 100%' }, { scaleY: 1.06 }, 0)
        .to(
          q('.mk'),
          {
            keyframes: [
              { x: 86, y: -19, duration: 0.175, ease: 'none' },
              { x: 150, y: -55, duration: 0.175, ease: 'none' },
              { x: 214, y: -121, duration: 0.175, ease: 'none' },
              { x: 300, y: -195, duration: 0.175, ease: 'none' }
            ]
          },
          0
        )
        .fromTo(q('.st'), { scale: 1, transformOrigin: '50% 50%' }, { scale: 1.35, duration: 0.35, stagger: 0.12, ease: 'back.out(2.5)' }, 0.05)
    }
  },

  // rounded warning sign with an offset outline shakes; alarm waves spread to both sides
  risk: {
    shapes: (
      <>
        <path className="w1" d="M118 220 Q96 262 118 304" fill="none" stroke={C.teal} strokeWidth={7} strokeLinecap="round" opacity={0} />
        <path className="w1" d="M382 220 Q404 262 382 304" fill="none" stroke={C.teal} strokeWidth={7} strokeLinecap="round" opacity={0} />
        <path className="w2" d="M90 196 Q58 262 90 328" fill="none" stroke={C.tealSoft} strokeWidth={6} strokeLinecap="round" opacity={0} />
        <path className="w2" d="M410 196 Q442 262 410 328" fill="none" stroke={C.tealSoft} strokeWidth={6} strokeLinecap="round" opacity={0} />
        <path d="M266 128 L404 380 L128 380 Z" fill="none" stroke={C.teal} strokeWidth={4} strokeLinejoin="round" />
        <g className="warn">
          <path d="M250 118 L388 370 L112 370 Z" fill={C.lime} stroke={C.lime} strokeWidth={22} strokeLinejoin="round" />
          <rect x={238} y={202} width={24} height={96} rx={12} fill={C.white} />
          <circle cx={250} cy={330} r={15} fill={C.white} />
        </g>
      </>
    ),
    build: (tl, q) => {
      gsap.set(q('.warn'), { transformOrigin: '50% 80%' })
      tl.to(
          q('.warn'),
          {
            keyframes: [
              { rotation: -7, duration: 0.16 },
              { rotation: 6, duration: 0.16 },
              { rotation: -3, duration: 0.14 },
              { rotation: 0, scale: 1.06, duration: 0.24 }
            ]
          },
          0
        )
        .fromTo(q('.w1'), { opacity: 0, x: (i: number) => (i ? -14 : 14) }, { opacity: 1, x: 0 }, 0.1)
        .fromTo(q('.w2'), { opacity: 0, x: (i: number) => (i ? -20 : 20) }, { opacity: 0.6, x: 0 }, 0.2)
    }
  },

  // stand up and stretch: the action ring turns, the figure raises its arms, sparkles of relief
  intervention: {
    shapes: (
      <>
        <DotGrid x={92} y={100} />
        <g className="ring">
          <path d="M328.4 161.5 A122 122 0 1 1 156.5 176.6" fill="none" stroke={C.tealSoft} strokeWidth={24} strokeLinecap="round" />
          <path d="M171.9 158.2 L171.8 189.5 L141.2 163.7 Z" fill={C.lime} />
        </g>
        <g className="inner">
          <circle cx={250} cy={255} r={78} fill={C.teal} />
          <circle cx={250} cy={214} r={13} fill={C.white} />
          <path d="M250 230 V284" stroke={C.white} strokeWidth={10} strokeLinecap="round" />
          <path className="arm-l" d="M250 246 L224 222" stroke={C.white} strokeWidth={9} strokeLinecap="round" />
          <path className="arm-r" d="M250 246 L276 222" stroke={C.white} strokeWidth={9} strokeLinecap="round" />
          <path d="M250 284 L234 316 M250 284 L266 316" stroke={C.white} strokeWidth={9} strokeLinecap="round" />
        </g>
        <path className="sp" d={star(372, 142, 20)} fill={C.lime} opacity={0} />
        <path className="sp" d={star(394, 330, 13)} fill={C.teal} opacity={0} />
        <path className="sp" d={star(116, 352, 15)} fill={C.limeSoft} opacity={0} />
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.ring'), { rotation: 160, svgOrigin: '250 255', ease: 'power3.inOut' }, 0)
        .to(q('.arm-l'), { rotation: 22, svgOrigin: '250 246' }, 0)
        .to(q('.arm-r'), { rotation: -22, svgOrigin: '250 246' }, 0)
        .to(q('.inner'), { scale: 1.04, transformOrigin: '50% 50%' }, 0)
        .fromTo(q('.sp'), { opacity: 0, scale: 0, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, stagger: 0.08, ease: 'back.out(2)' }, 0.25)
    }
  },

  // session reports with charts fan out; the clock badge spins its hands
  history: {
    shapes: (
      <>
        <rect className="p3" x={160} y={128} width={196} height={252} rx={20} fill={C.sandDeep} />
        <rect className="p2" x={160} y={128} width={196} height={252} rx={20} fill={C.tealSoft} />
        <g className="p1">
          <rect x={160} y={128} width={196} height={252} rx={20} fill={C.teal} />
          <rect x={184} y={156} width={112} height={14} rx={7} fill={C.white} />
          <rect x={184} y={182} width={80} height={10} rx={5} fill={C.tealPale} />
          <rect x={188} y={252} width={18} height={48} rx={6} fill={C.white} />
          <rect x={214} y={232} width={18} height={68} rx={6} fill={C.white} />
          <rect x={240} y={262} width={18} height={38} rx={6} fill={C.white} />
          <path d="M276 290 L298 264 L316 276 L336 242" fill="none" stroke={C.white} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M310 128 H338 V180 L324 168 L310 180 Z" fill={C.lime} />
        </g>
        <g className="clock">
          <circle cx={176} cy={352} r={34} fill={C.white} />
          <circle cx={176} cy={352} r={25} fill="none" stroke={C.teal} strokeWidth={5} />
          <path className="hh" d="M176 352 V336" stroke={C.tealDeep} strokeWidth={5} strokeLinecap="round" />
          <path className="mh" d="M176 352 H192" stroke={C.tealDeep} strokeWidth={4} strokeLinecap="round" />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.fromTo(q('.p3'), { rotation: -7, transformOrigin: '0% 100%' }, { rotation: -16, x: -16 }, 0)
        .fromTo(q('.p2'), { rotation: -3.5, transformOrigin: '0% 100%' }, { rotation: -8, x: -6 }, 0)
        .to(q('.p1'), { y: -12 }, 0)
        .fromTo(q('.clock'), { scale: 0.82, transformOrigin: '50% 50%' }, { scale: 1, ease: 'back.out(2)' }, 0.1)
        .to(q('.mh'), { rotation: 300, svgOrigin: '176 352' }, 0)
        .to(q('.hh'), { rotation: 25, svgOrigin: '176 352' }, 0)
    }
  },

  // play: twelve progress ticks light up in sequence while the replay arrow turns
  replay: {
    shapes: (
      <>
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} className="tk" x={246} y={95} width={8} height={22} rx={4} fill={C.tealSoft} transform={`rotate(${i * 30} 250 255)`} />
        ))}
        <circle className="disc" cx={250} cy={255} r={108} fill={C.teal} />
        <circle cx={250} cy={255} r={84} fill="none" stroke={C.tealSoft} strokeWidth={3} />
        <g className="arc">
          <path d="M228.5 132.9 A124 124 0 1 1 133.5 212.6" fill="none" stroke={C.white} strokeWidth={7} strokeLinecap="round" />
          <path d="M139 197.6 L143.8 216.4 L123.2 208.8 Z" fill={C.white} />
        </g>
        <path className="play" d="M228 210 L300 255 L228 300 Z" fill={C.lime} stroke={C.lime} strokeWidth={14} strokeLinejoin="round" />
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.tk'), { fill: C.lime, duration: 0.2, stagger: 0.045 }, 0)
        .to(q('.arc'), { rotation: 120, svgOrigin: '250 255' }, 0)
        .to(q('.disc'), { scale: 0.94, transformOrigin: '50% 50%' }, 0)
        .to(q('.play'), { x: 8, scale: 1.14, transformOrigin: '35% 50%', ease: 'back.out(2)' }, 0.1)
    }
  },

  // a data network under the magnifier: the lens moves in, the network turns, nodes swell
  research: {
    shapes: (
      <>
        <DotGrid x={366} y={96} color={C.limeSoft} />
        <g className="net">
          {[
            [176, 196, 316, 170],
            [176, 196, 238, 312],
            [316, 170, 238, 312],
            [316, 170, 368, 282],
            [238, 312, 368, 282],
            [176, 196, 130, 300],
            [238, 312, 130, 300]
          ].map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.tealPale} strokeWidth={5} strokeLinecap="round" />
          ))}
          <circle className="n" cx={176} cy={196} r={34} fill={C.teal} />
          <circle className="n" cx={316} cy={170} r={26} fill={C.lime} />
          <circle className="n" cx={238} cy={312} r={42} fill={C.tealSoft} />
          <circle className="n" cx={368} cy={282} r={22} fill={C.white} stroke={C.teal} strokeWidth={5} />
          <circle className="n" cx={130} cy={300} r={18} fill={C.limeSoft} />
        </g>
        <g className="lens">
          <rect x={366} y={343} width={24} height={70} rx={12} transform="rotate(-45 378 378)" fill={C.tealDeep} />
          <circle cx={300} cy={300} r={70} fill="none" stroke={C.teal} strokeWidth={14} />
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.net'), { rotation: 14, svgOrigin: '250 250' }, 0)
        .to(q('.n'), { scale: 1.14, transformOrigin: '50% 50%', stagger: 0.05, ease: 'back.out(2)' }, 0.05)
        .to(q('.lens'), { x: -36, y: -40, scale: 1.08, transformOrigin: '30% 30%' }, 0)
    }
  },

  // model versions as flat stacked layers: they spread apart, version dots pulse, the release check pops
  models: {
    shapes: (
      <>
        <g className="L3">
          <path d={rhombus(320)} fill={C.sandDeep} />
          <circle className="vd" cx={330} cy={320} r={7} fill={C.white} />
        </g>
        <g className="L2">
          <path d={rhombus(250)} fill={C.tealSoft} />
          <circle className="vd" cx={318} cy={250} r={7} fill={C.white} />
          <circle className="vd" cx={342} cy={250} r={7} fill={C.white} />
        </g>
        <g className="L1">
          <path d={rhombus(180)} fill={C.lime} />
          <circle className="vd" cx={306} cy={180} r={7} fill={C.white} />
          <circle className="vd" cx={330} cy={180} r={7} fill={C.white} />
          <circle className="vd" cx={354} cy={180} r={7} fill={C.white} />
          <g className="ok">
            <circle cx={250} cy={92} r={26} fill={C.teal} />
            <path d="M239 93 L247 101 L262 85" fill="none" stroke={C.white} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.L1'), { y: -34 }, 0)
        .to(q('.L3'), { y: 34 }, 0)
        .to(q('.L2'), { scale: 1.04, transformOrigin: '50% 50%' }, 0)
        .to(q('.vd'), { scale: 1.4, transformOrigin: '50% 50%', stagger: 0.05 }, 0.1)
        .fromTo(q('.ok'), { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, ease: 'back.out(2)' }, 0.25)
    }
  },

  // question bubble with typing dots, the answer bubble with source lines grows in, sparkles turn
  knowledge: {
    shapes: (
      <>
        <g className="b1">
          <rect x={112} y={126} width={196} height={132} rx={40} fill={C.teal} />
          <path d="M150 250 L140 300 L196 254 Z" fill={C.teal} />
          <circle className="d" cx={166} cy={192} r={13} fill={C.white} />
          <circle className="d" cx={210} cy={192} r={13} fill={C.white} />
          <circle className="d" cx={254} cy={192} r={13} fill={C.white} />
        </g>
        <g className="b2">
          <rect x={214} y={236} width={182} height={120} rx={36} fill={C.lime} />
          <path d="M352 348 L380 394 L322 352 Z" fill={C.lime} />
          <rect className="ln" x={244} y={268} width={116} height={12} rx={6} fill={C.white} />
          <rect className="ln" x={244} y={292} width={92} height={12} rx={6} fill={C.white} />
          <rect className="ln" x={244} y={316} width={104} height={12} rx={6} fill={C.white} />
        </g>
        <path className="sp" d={star(382, 150, 20)} fill={C.lime} />
        <path className="sp" d={star(126, 336, 14)} fill={C.teal} />
        <path className="sp" d={star(408, 214, 10)} fill={C.tealSoft} />
      </>
    ),
    build: (tl, q) => {
      tl.to(q('.d'), { y: -12, duration: 0.35, stagger: 0.08, ease: 'back.out(2)' }, 0)
        .to(q('.b1'), { y: -6 }, 0)
        .fromTo(q('.b2'), { scale: 0.9, y: 10, transformOrigin: '30% 30%' }, { scale: 1, y: 0, ease: 'back.out(1.6)' }, 0.05)
        .fromTo(q('.ln'), { scaleX: 0.45, transformOrigin: '0% 50%' }, { scaleX: 1, stagger: 0.07 }, 0.15)
        .fromTo(
          q('.sp'),
          { scale: 0.5, rotation: -30, opacity: 0.6, transformOrigin: '50% 50%' },
          { scale: 1.1, rotation: 0, opacity: 1, stagger: 0.06 },
          0.1
        )
    }
  }
}

// ------------------------------------------------------------------ component
interface GeoIconProps {
  name: GeoIconName
  /** plays forward while true, reverses when false (reference: lottie play / setDirection(-1)) */
  active: boolean
  className?: string
}

export default function GeoIcon({ name, active, className }: GeoIconProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const tlRef = useRef<Timeline | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ paused: true, defaults: { duration: 0.7, ease: 'power2.inOut' } })
      const q = gsap.utils.selector(svg)
      commonBuild(tl, q)
      ICONS[name].build(tl, q)
      tlRef.current = tl
    }, svg)
    return () => {
      ctx.revert()
      tlRef.current = null
    }
  }, [name])

  useEffect(() => {
    const tl = tlRef.current
    if (!tl) return
    if (active) tl.timeScale(1).play()
    else tl.timeScale(1.25).reverse()
  }, [active])

  return (
    <svg ref={svgRef} viewBox="0 0 500 500" className={className} aria-hidden>
      {ICONS[name].shapes}
    </svg>
  )
}
