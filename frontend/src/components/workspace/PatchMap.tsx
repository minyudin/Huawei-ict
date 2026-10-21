'use client'
// The 12-electrode mesh patch at L4–L5 seen from behind (CH1–CH6 viewer-left of the spine, CH7–CH12 right,
// two staggered rows of three per side), each island tinted by its electrode's SQI. Hovering an electrode (or
// passing `active` from the strip under the waveform) lifts it and names its reading.
import { LEFT_GROUP, PATCH_CHANNELS } from '@/lib/channels'
import type { ChannelType, SignalQuality } from '@/lib/types'
import { C } from './palette'

const COLS = [52, 84, 116, 184, 216, 248]
const ROWS = [50, 88]
const GOLD = '#D2AE48'

export function sqiTone(sqi?: number) {
  if (typeof sqi !== 'number') return C.g250
  if (sqi >= 70) return C.teal
  if (sqi >= 40) return '#A9DCD1'
  return '#D9A39C'
}

function pos(ch: ChannelType): [number, number] {
  const i = PATCH_CHANNELS.indexOf(ch)
  const right = i >= 6
  const k = i % 6
  return [COLS[(right ? 3 : 0) + (k % 3)], ROWS[Math.floor(k / 3)] + (k % 3 === 1 ? 6 : 0)]
}

function star(cx: number, cy: number, ro: number, ri: number) {
  return (
    Array.from({ length: 16 }, (_, k) => {
      const r = k % 2 ? ri : ro
      const a = (Math.PI * k) / 8 - Math.PI / 2
      return `${k ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`
    }).join(' ') + ' Z'
  )
}

function bridge([x0, y0]: [number, number], [x1, y1]: [number, number]) {
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 1
  const [nx, ny] = [(-dy / len) * 5, (dx / len) * 5]
  return `M${x0} ${y0} Q${(x0 + mx) / 2 + nx} ${(y0 + my) / 2 + ny} ${mx} ${my} T${x1} ${y1}`
}

const LINKS: [ChannelType, ChannelType][] = (() => {
  const out: [ChannelType, ChannelType][] = []
  for (const g of [LEFT_GROUP, PATCH_CHANNELS.slice(6)]) {
    for (let k = 0; k < 6; k++) {
      if (k % 3 < 2) out.push([g[k], g[k + 1]])
      if (k < 3) out.push([g[k], g[k + 3]])
    }
  }
  return out
})()

export default function PatchMap({
  quality,
  active,
  onActive
}: {
  quality: SignalQuality | null
  active: ChannelType | null
  onActive: (ch: ChannelType | null) => void
}) {
  const per = quality?.perChannel ?? {}
  const a = active ? per[active] : undefined
  return (
    <div>
      <svg viewBox="0 0 300 140" className="h-auto w-full" role="img" aria-label="L4–L5 处 12 电极贴片与各电极信号质量" onMouseLeave={() => onActive(null)}>
        <rect x={28} y={26} width={244} height={92} rx={22} fill="#F5FAF8" stroke="#D9ECE6" />
        <line x1={150} x2={150} y1={10} y2={132} stroke="#C9C3B6" strokeDasharray="3 4" />
        <text x={156} y={18} fontSize={10} fill={C.ink4}>L4</text>
        <text x={156} y={130} fontSize={10} fill={C.ink4}>L5</text>
        <text x={34} y={18} fontSize={10} fill={C.ink4}>左侧竖脊肌</text>
        <text x={266} y={18} fontSize={10} fill={C.ink4} textAnchor="end">右侧竖脊肌</text>
        {LINKS.map(([p, q], i) => (
          <path key={i} d={bridge(pos(p), pos(q))} fill="none" stroke="#C8E3DC" strokeWidth={1.4} />
        ))}
        {PATCH_CHANNELS.map((ch) => {
          const [cx, cy] = pos(ch)
          const on = active === ch
          const sqi = per[ch]?.sqi
          return (
            <g key={ch} onMouseEnter={() => onActive(ch)} className="cursor-default">
              <circle cx={cx} cy={cy} r={15} fill="transparent" />
              {on && <circle cx={cx} cy={cy} r={14} fill="none" stroke={C.teal600} strokeWidth={1.2} />}
              <path d={star(cx, cy, on ? 10 : 8.5, on ? 5 : 4.2)} fill={sqiTone(sqi)} stroke={C.white} strokeWidth={1.2} style={{ transition: 'all 200ms ease' }} />
              <circle cx={cx} cy={cy} r={2.4} fill={GOLD} />
            </g>
          )
        })}
      </svg>
      <p className="mt-1 h-5 text-center text-[12px] tabular-nums text-ink-3">
        {active ? `${active} · ${typeof a?.sqi === 'number' ? `SQI ${Math.round(a.sqi)}` : '无数据'}` : 'L4–L5 · 12 电极柔性贴片'}
      </p>
    </div>
  )
}
