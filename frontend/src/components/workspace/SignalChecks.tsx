'use client'
// The five things that spoil a sEMG recording, each with a line icon, its current state and — only when it is
// detected — what to do about it. Thresholds follow backend-ai/app/quality/sqi.py.
import clsx from 'clsx'
import type { SignalQuality } from '@/lib/types'

type Check = { key: string; name: string; icon: React.ReactNode; bad: (q: SignalQuality) => boolean; value?: (q: SignalQuality) => string; fix: string }

const I = 'h-[18px] w-[18px] fill-none stroke-current'
const CHECKS: Check[] = [
  {
    key: 'contact',
    name: '电极接触',
    icon: (
      <svg viewBox="0 0 20 20" className={I} strokeWidth={1.4}>
        <rect x={3} y={6} width={14} height={8} rx={3} />
        <circle cx={7} cy={10} r={1.3} />
        <circle cx={13} cy={10} r={1.3} />
      </svg>
    ),
    bad: (q) => !!q.contact && q.contact !== 'GOOD',
    value: (q) => (q.contact === 'DETACHED' ? '脱落' : q.contact === 'POOR' ? '接触不良' : '良好'),
    fix: '按压贴片边缘，必要时用酒精棉擦拭皮肤后重新贴附。'
  },
  {
    key: 'powerline',
    name: '工频干扰',
    icon: (
      <svg viewBox="0 0 20 20" className={I} strokeWidth={1.4}>
        <path d="M2 10 Q4 4 6 10 T10 10 T14 10 T18 10" />
      </svg>
    ),
    bad: (q) => (q.powerlineNoise ?? 0) > 0.25,
    value: (q) => (typeof q.powerlineNoise === 'number' ? `${(q.powerlineNoise * 100).toFixed(1)}%` : '—'),
    fix: '远离充电器、电源线和显示器，确认参考电极贴牢。'
  },
  {
    key: 'drift',
    name: '基线漂移',
    icon: (
      <svg viewBox="0 0 20 20" className={I} strokeWidth={1.4}>
        <path d="M2 13 C6 13 7 7 11 7 S16 11 18 9" />
        <path d="M2 16 H18" strokeDasharray="2 2" />
      </svg>
    ),
    bad: (q) => (q.baselineDrift ?? 0) > 0.25,
    value: (q) => (typeof q.baselineDrift === 'number' ? `${(q.baselineDrift * 100).toFixed(1)}%` : '—'),
    fix: '多为出汗或贴片松动，稍等片刻或重新按压贴片。'
  },
  {
    key: 'motion',
    name: '运动伪迹',
    icon: (
      <svg viewBox="0 0 20 20" className={I} strokeWidth={1.4}>
        <path d="M2 10 H6 L8 4 L11 16 L13 10 H18" />
      </svg>
    ),
    bad: (q) => !!q.motionArtifact,
    fix: '保持坐姿稳定，避免频繁扭动或拉扯导线。'
  },
  {
    key: 'saturation',
    name: '信号饱和',
    icon: (
      <svg viewBox="0 0 20 20" className={I} strokeWidth={1.4}>
        <path d="M2 14 L5 6 H9 L11 14 L13 6 H17" />
        <path d="M2 5 H18" strokeDasharray="2 2" />
      </svg>
    ),
    bad: (q) => !!q.saturation,
    fix: '检查采集模块的增益设置，或重新上电。'
  }
]

export default function SignalChecks({ quality }: { quality: SignalQuality | null }) {
  const messages = quality?.messages ?? []
  return (
    <div>
      <ul className="divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
        {CHECKS.map((c) => {
          const bad = quality ? c.bad(quality) : false
          return (
            <li key={c.key} className="grid grid-cols-[22px_88px_1fr_auto] items-start gap-3 py-2.5 text-[13px]">
              <span className={clsx('mt-[1px]', bad ? 'text-[#B8625C]' : 'text-teal')}>{c.icon}</span>
              <span className="text-ink">{c.name}</span>
              <span className={clsx('leading-[1.6]', bad ? 'text-[#9E4A44]' : 'text-ink/40')}>{!quality ? '等待信号' : bad ? c.fix : '正常'}</span>
              <span className="tabular-nums text-[12px] text-ink/45">{quality && c.value ? c.value(quality) : ''}</span>
            </li>
          )
        })}
      </ul>
      {messages.length > 0 && (
        <p className="mt-3 text-[12px] leading-[1.7] text-ink/50">
          {messages.slice(0, 3).join('；')}
          {messages.length > 3 ? ` 等 ${messages.length} 条` : ''}
        </p>
      )}
    </div>
  )
}
