'use client'
// One line of 12 electrode cells (CH1–CH6 | CH7–CH12) coloured by per-channel SQI — the signal-quality view,
// reduced to what matters while monitoring.
import clsx from 'clsx'
import { LEFT_GROUP, RIGHT_GROUP } from '@/lib/channels'
import type { SignalQuality } from '@/lib/types'

function tone(sqi?: number) {
  if (typeof sqi !== 'number') return 'bg-[#ECE9E1]'
  if (sqi >= 70) return 'bg-teal'
  if (sqi >= 40) return 'bg-[#BFE3DA]'
  return 'bg-[#E3B8B2]'
}

export default function ElectrodeStrip({ quality }: { quality: SignalQuality | null }) {
  const per = quality?.perChannel ?? {}
  const good = quality?.goodChannels
  const total = quality?.totalChannels ?? 12
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <span className="text-[12px] text-ink/50">电极</span>
      <div className="flex flex-1 items-center gap-3">
        {[LEFT_GROUP, RIGHT_GROUP].map((g, gi) => (
          <div key={gi} className="flex flex-1 gap-1">
            {g.map((ch) => {
              const sqi = per[ch]?.sqi
              return (
                <span
                  key={ch}
                  title={typeof sqi === 'number' ? `${ch} · SQI ${Math.round(sqi)}` : `${ch} · 无数据`}
                  className={clsx('h-2 flex-1 rounded-full', tone(sqi))}
                />
              )
            })}
          </div>
        ))}
      </div>
      <span className="text-[12px] tabular-nums text-ink/50">
        {typeof good === 'number' ? `${good} / ${total} 良好` : typeof quality?.sqi === 'number' ? `SQI ${Math.round(quality.sqi)}` : '等待信号'}
      </span>
    </div>
  )
}
