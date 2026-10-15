'use client'
import { QUALITY_TEXT, fmt, isNum, pct, qualityColor } from '@/lib/format'
import { sideText, splitBySide } from '@/lib/channels'
import type { ChannelFeature, ChannelQuality } from '@/lib/types'

/**
 * 12-electrode FES patch status: left group / right group, one cell per electrode with SQI, contact,
 * RMS and multi-peak ratio. Works for any channel set (legacy LEFT/RIGHT shows two cells).
 */
export default function ElectrodeGrid({
  channels,
  quality,
  features,
  compact = false
}: {
  channels: string[]
  quality?: Partial<Record<string, ChannelQuality>> | null
  features?: Partial<Record<string, ChannelFeature>> | null
  compact?: boolean
}) {
  const { left, right } = splitBySide(channels)
  const groups = [
    { side: 'LEFT' as const, list: left },
    { side: 'RIGHT' as const, list: right }
  ].filter((g) => g.list.length)
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <div key={g.side}>
          <div className="mb-1.5 text-[11px] tracking-widest text-dim">
            {sideText(g.side)}{g.list.length > 1 ? ` · ${g.list[0]}–${g.list[g.list.length - 1]}` : ''}
          </div>
          <div className={`grid gap-2 ${g.list.length > 2 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-2'}`}>
            {g.list.map((ch) => {
              const q = quality?.[ch]
              const f = features?.[ch]
              const color = qualityColor(q?.contact, q?.sqi)
              return (
                <div key={ch} className="rounded-xl border border-line px-2.5 py-2" style={q && q.contact !== 'GOOD' ? { borderColor: color + '88' } : undefined}>
                  <div className="flex items-center justify-between">
                    <span className="num text-[11px] text-white">{ch}</span>
                    <span className="h-2 w-2 rounded-full" style={{ background: q ? color : 'rgba(255,255,255,0.15)' }} />
                  </div>
                  <div className="num mt-0.5 text-lg font-light" style={{ color: q ? color : undefined }}>
                    {isNum(q?.sqi) ? Math.round(q!.sqi) : '—'}
                    <span className="ml-1 text-[10px] text-dim">SQI</span>
                  </div>
                  {!compact && (
                    <div className="mt-0.5 space-y-0.5 text-[10px] text-dim">
                      <div>接触 {q?.contact ? QUALITY_TEXT[q.contact] || q.contact : '—'}</div>
                      <div className="num">RMS {isNum(f?.rms) ? fmt(f!.rms! * 1000, 1) + ' µV' : '—'}</div>
                      <div className="num">MPR {isNum(f?.multiPeakRatio) ? pct(f!.multiPeakRatio) : '—'}</div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
