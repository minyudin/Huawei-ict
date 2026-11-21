// =============================================================================
// ParticlePatch — the 12-channel EMG patch drawn in the material of the hero particle blobs (particle-blob.png): a shell
// of small white particles, dense along the rim and sparse in the middle, softened by a slight blur.
//
//   • shape: rounded rectangle (signed distance field); particles are sampled inside it and kept with a
//     probability that rises towards the edge (rim-lit "bubble" look);
//   • electrodes: 2 rows x 6 (CH1–CH6 left, CH7–CH12 right), each a tiny bubble — a dense particle ring, a few
//     inner particles and a bright core; they twinkle in sequence (CSS .pp-electrode, site.src.css);
//   • deterministic: a seeded PRNG, so server and client render the exact same markup (no hydration mismatch).
// =============================================================================
'use client'

import { useId } from 'react'

const W = 600
const H = 400
const PATCH = { cx: 300, cy: 200, hw: 240, hh: 128, r: 92 } // centre, half width / height, corner radius
const ELECTRODE_R = 22
const ELECTRODES = [165, 235].flatMap((y) => [0, 1, 2, 3, 4, 5].map((c) => ({ x: 300 + (c - 2.5) * 62, y })))

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** signed distance to the rounded patch outline (< 0 inside) */
function sdPatch(x: number, y: number) {
  const qx = Math.abs(x - PATCH.cx) - (PATCH.hw - PATCH.r)
  const qy = Math.abs(y - PATCH.cy) - (PATCH.hh - PATCH.r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - PATCH.r
}

interface Dot {
  x: number
  y: number
  r: number
  o: number
}

const r1 = (v: number) => Math.round(v * 10) / 10

function buildShell(): Dot[] {
  const rnd = mulberry32(20260517)
  const dots: Dot[] = []
  for (let i = 0; i < 15000; i++) {
    const x = PATCH.cx - PATCH.hw + rnd() * PATCH.hw * 2
    const y = PATCH.cy - PATCH.hh + rnd() * PATCH.hh * 2
    const d = sdPatch(x, y)
    if (d > 0) continue
    if (ELECTRODES.some((e) => Math.hypot(x - e.x, y - e.y) < ELECTRODE_R + 5)) continue
    const keep = 0.05 + 0.95 * Math.exp(d / 20) // d <= 0: 1 at the rim, fading inwards
    if (rnd() > keep) continue
    dots.push({ x: r1(x), y: r1(y), r: r1(0.9 + rnd() * 1.7), o: r1(0.45 + rnd() * 0.55) })
  }
  return dots
}

function buildElectrode(i: number): Dot[] {
  const rnd = mulberry32(7919 * (i + 1))
  const { x, y } = ELECTRODES[i]
  const dots: Dot[] = []
  for (let k = 0; k < 64; k++) {
    const a = rnd() * Math.PI * 2
    const rr = ELECTRODE_R + (rnd() - 0.5) * 4
    dots.push({ x: r1(x + Math.cos(a) * rr), y: r1(y + Math.sin(a) * rr), r: r1(0.9 + rnd() * 1.3), o: r1(0.6 + rnd() * 0.4) })
  }
  for (let k = 0; k < 10; k++) {
    const a = rnd() * Math.PI * 2
    const rr = rnd() * (ELECTRODE_R - 7)
    dots.push({ x: r1(x + Math.cos(a) * rr), y: r1(y + Math.sin(a) * rr), r: r1(0.8 + rnd()), o: r1(0.4 + rnd() * 0.4) })
  }
  return dots
}

const SHELL = buildShell()
const ELECTRODE_DOTS = ELECTRODES.map((_, i) => buildElectrode(i))

export default function ParticlePatch({ className = '' }: { className?: string }) {
  const fid = `pp${useId().replace(/:/g, '')}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden>
      <defs>
        <filter id={fid} x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="0.35" />
        </filter>
      </defs>
      <g filter={`url(#${fid})`} fill="#FFFFFF">
        {SHELL.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} opacity={d.o} />
        ))}
        {ELECTRODE_DOTS.map((dots, i) => (
          <g key={i} className="pp-electrode" style={{ '--i': i } as React.CSSProperties}>
            {dots.map((d, k) => (
              <circle key={k} cx={d.x} cy={d.y} r={d.r} opacity={d.o} />
            ))}
            <circle cx={ELECTRODES[i].x} cy={ELECTRODES[i].y} r={3.6} />
          </g>
        ))}
      </g>
    </svg>
  )
}
