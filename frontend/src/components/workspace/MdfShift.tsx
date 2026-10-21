'use client'
import { C } from './palette'
// Why the median frequency matters: the session's start and current power spectra (gamma-shaped sketches placed
// so their medians sit at the measured MDFs) beside the muscle-fibre plate. Shape is illustrative; the two MDF
// values are measured.
const W = 520
const H = 150
const PAD = { l: 8, r: 8, t: 18, b: 26 }
const F_MAX = 400
const K = 3

const x = (f: number) => PAD.l + (f / F_MAX) * (W - PAD.l - PAD.r)

function curve(mdf: number) {
  const theta = mdf / (K - 1 / 3)
  const peak = Math.pow((K - 1) * theta, K - 1) * Math.exp(-(K - 1))
  const pts: string[] = []
  for (let f = 0; f <= F_MAX; f += 4) {
    const v = (Math.pow(f, K - 1) * Math.exp(-f / theta)) / peak
    pts.push(`${x(f).toFixed(1)},${(H - PAD.b - v * (H - PAD.t - PAD.b)).toFixed(1)}`)
  }
  return `M${pts.join(' L')}`
}

export default function MdfShift({ first, last }: { first: number; last: number }) {
  const change = ((last - first) / first) * 100
  const down = change < 0
  const now = down && change <= -5 ? C.risk : C.teal600
  return (
    <div className="grid items-center gap-8 md:grid-cols-[140px_1fr]">
      <figure className="hidden md:block">
        <div className="aspect-square overflow-hidden rounded-full border border-rule bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-decoded plate, see lib/assets */}
          <img src="/myoguard/muscle-fiber.webp" alt="竖脊肌纤维" className="h-full w-full scale-110 object-cover" />
        </div>
        <figcaption className="mt-2 text-center text-[11px] text-ink-3">竖脊肌纤维</figcaption>
      </figure>
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[560px]" role="img" aria-label="开始与当前的肌电功率谱">
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#E3DED3" />
          {[0, 100, 200, 300, 400].map((f) => (
            <text key={f} x={x(f)} y={H - 8} fontSize={10} fill={C.ink4} textAnchor={f === 0 ? 'start' : f === F_MAX ? 'end' : 'middle'}>
              {f}
              {f === F_MAX ? ' Hz' : ''}
            </text>
          ))}
          <path d={curve(first)} fill="none" stroke={C.teal400} strokeWidth={1.6} strokeDasharray="4 4" />
          <path d={`${curve(last)} L${x(F_MAX)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`} fill={now} opacity={0.08} />
          <path d={curve(last)} fill="none" stroke={now} strokeWidth={2} />
          {[
            { f: first, c: '#7CCBBE', t: `开始 ${first.toFixed(0)} Hz`, dy: 0 },
            { f: last, c: now, t: `当前 ${last.toFixed(0)} Hz`, dy: 0 }
          ].map((m, i) => {
            const left = i === 0 ? first >= last : first < last
            return (
              <g key={i}>
                <line x1={x(m.f)} x2={x(m.f)} y1={PAD.t - 4} y2={H - PAD.b} stroke={m.c} strokeWidth={1} />
                <text x={x(m.f) + (left ? 5 : -5)} y={PAD.t - 6} fontSize={11} fill={m.c} textAnchor={left ? 'start' : 'end'}>
                  {m.t}
                </text>
              </g>
            )
          })}
        </svg>
        <p className="mt-3 max-w-[560px] text-[13px] leading-[1.8] text-ink-3">
          肌肉疲劳时，肌纤维传导速度变慢，肌电功率谱整体向低频移动，中值频率（MDF）随之下降。本次会话 MDF
          <span className="mx-1 tabular-nums text-ink">{`${change > 0 ? '+' : ''}${change.toFixed(1)}%`}</span>
          {down ? '，频谱已向低频移动。' : '，暂未出现低频移动。'}
          <span className="text-ink-3">谱形为示意，两个 MDF 为实测值。</span>
        </p>
      </div>
    </div>
  )
}
