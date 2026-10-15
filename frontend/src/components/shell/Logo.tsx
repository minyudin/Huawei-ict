import clsx from 'clsx'

export default function Logo({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <span className={clsx('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <defs>
          <linearGradient id="mg-g" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#50b9af" />
            <stop offset="1" stopColor="#a6db50" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#mg-g)" />
        <path d="M5 17h5l2.2-6 3.4 12 3-9 1.8 3H27" fill="none" stroke="#0b1214" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={clsx('text-lg font-medium tracking-wide', dark ? 'text-ink' : 'text-white')}>
        Myo<span className="text-lime">Guard</span>
      </span>
    </span>
  )
}
