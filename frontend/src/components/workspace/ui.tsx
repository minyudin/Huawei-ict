'use client'
// =============================================================================
// Workspace UI kit — no cards. One warm-white surface; hierarchy comes from type (HarmonyOS Sans SC), spacing
// and hairlines, the way Devin / DS Harness are built. Teal is reserved for actions, the current item and live
// state; risk keeps the teal family, only HIGH uses a muted red.
// Type scale (px): 30 display numbers · 26 page title · 19 heading · 15 section title · 14/13 body · 12/11 caption.
// The overview poster (dashboard) has its own larger scale on purpose.
// =============================================================================
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import type { RiskLevel, SessionStatus } from '@/lib/types'
import { C } from './palette'

export const LINE = 'border-rule'

// ---------------------------------------------------------------- page heading
export function PageHeading({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header data-reveal className="mb-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[26px] font-medium leading-snug text-ink">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[14px] leading-relaxed text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </header>
  )
}

// ---------------------------------------------------------------- section (no box)
export function Section({
  title,
  meta,
  actions,
  children,
  className
}: {
  title?: React.ReactNode
  meta?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section data-reveal className={className}>
      {(title || actions) && (
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <div className="flex items-baseline gap-3">
            {title && <h2 className="text-[15px] font-medium text-ink">{title}</h2>}
            {meta && <span className="text-[12px] text-ink-3">{meta}</span>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

// ---------------------------------------------------------------- inline stats
const STAT_COLS = { 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5' } as const

export function Stats({ children, cols = 4 }: { children: React.ReactNode; cols?: keyof typeof STAT_COLS }) {
  return (
    <dl data-reveal className={clsx('grid grid-cols-2 gap-x-8 gap-y-6', STAT_COLS[cols])}>
      {children}
    </dl>
  )
}

/** Animates a number from its previous value to the new one (≈600 ms); instant when the user prefers reduced motion. */
export function useCountUp(target: number | null, duration = 600): number | null {
  const [shown, setShown] = useState<number | null>(target)
  const from = useRef<number | null>(target)
  useEffect(() => {
    if (target === null || from.current === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = target
      setShown(target)
      return
    }
    const start = from.current
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / duration)
      const e = 1 - Math.pow(1 - k, 3)
      setShown(start + (target - start) * e)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return shown
}

const NUMERIC = /^(-?\d+(?:\.\d+)?)(%?)$/
function CountUpText({ value }: { value: string }) {
  const m = value.match(NUMERIC)!
  const target = Number(m[1])
  const decimals = (m[1].split('.')[1] || '').length
  const n = useCountUp(target)
  return <>{(n ?? target).toFixed(decimals)}{m[2]}</>
}

export function Stat({
  label,
  value,
  unit,
  foot,
  tone = 'default'
}: {
  label: string
  value: React.ReactNode
  unit?: string
  foot?: React.ReactNode
  tone?: 'default' | 'live' | 'alert'
}) {
  const wordy = typeof value === 'string' && /[^\d.%—\-\s]/.test(value) && value.length > 3
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : null
  const shown = text !== null && NUMERIC.test(text) ? <CountUpText value={text} /> : value
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-3">{label}</dt>
      <dd className="mt-2 flex items-baseline gap-1">
        <span
          className={clsx(
            'leading-none tabular-nums',
            wordy ? 'text-[19px] font-medium' : 'text-[30px]',
            tone === 'live' ? 'text-teal' : tone === 'alert' ? 'text-risk-ink' : 'text-ink'
          )}
        >
          {shown}
        </span>
        {unit && <span className="text-[13px] text-ink-3">{unit}</span>}
      </dd>
      {foot && <dd className="mt-2 text-[12px] text-ink-3">{foot}</dd>}
    </div>
  )
}

// ---------------------------------------------------------------- term: Chinese first, abbreviation as a quiet suffix
const ABBR = /\s+([A-Za-z][A-Za-z0-9_\-]*)$/
export function Term({ text, className }: { text: string; className?: string }) {
  const m = text.match(ABBR)
  if (!m) return <span className={className}>{text}</span>
  return (
    <span className={className}>
      {text.slice(0, m.index)}
      <span className="ml-1 text-[0.85em] text-ink-3">{m[1]}</span>
    </span>
  )
}

// ---------------------------------------------------------------- buttons & links
const BTN_BASE =
  'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50'
const BTN_VARIANT = {
  primary: 'bg-teal text-white hover:bg-teal-600',
  secondary: 'border border-g-300 bg-transparent text-ink hover:border-ink/40',
  ghost: 'bg-transparent text-ink-3 hover:text-ink',
  danger: 'bg-err text-white hover:bg-err/90'
}
const BTN_SIZE = { md: 'h-9 px-4 text-[14px]', sm: 'h-8 px-3.5 text-[13px]' }
type BtnStyle = { variant?: keyof typeof BTN_VARIANT; size?: keyof typeof BTN_SIZE }

export function Button({ variant = 'primary', size = 'md', className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & BtnStyle) {
  return <button type="button" className={clsx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className)} {...props} />
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children
}: { href: string; className?: string; children: React.ReactNode } & BtnStyle) {
  return (
    <Link href={href} className={clsx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className)}>
      {children}
    </Link>
  )
}

export function ArrowLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={clsx('group inline-flex items-center gap-1 text-[13px] text-ink-3 transition-colors hover:text-ink', className)}>
      {children}
      <span className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
    </Link>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={clsx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)} />
}

// ---------------------------------------------------------------- status (dot + text, no pills)
export function riskLevelOf(level?: RiskLevel | null, score?: number | null): RiskLevel | null {
  if (level) return level
  if (typeof score !== 'number' || Number.isNaN(score)) return null
  return score >= 60 ? 'HIGH' : score >= 30 ? 'MEDIUM' : 'LOW'
}

export const RISK_DOT: Record<RiskLevel, string> = { LOW: 'bg-teal-400', MEDIUM: 'bg-teal', HIGH: 'bg-risk' }
const RISK_TEXT: Record<RiskLevel, { label: string; cls: string }> = {
  LOW: { label: '低风险', cls: 'text-ink-3' },
  MEDIUM: { label: '中风险', cls: 'text-ink-2' },
  HIGH: { label: '高风险', cls: 'text-risk-ink' }
}

export function RiskText({ level, score }: { level?: RiskLevel | null; score?: number | null }) {
  const lv = riskLevelOf(level, score)
  if (!lv) return <span className="text-ink-3">—</span>
  return (
    <span className={clsx('inline-flex items-center gap-1.5', RISK_TEXT[lv].cls)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full', RISK_DOT[lv])} />
      {RISK_TEXT[lv].label}
      {typeof score === 'number' && <span className="tabular-nums">{Math.round(score)}</span>}
    </span>
  )
}

const STATUS: Record<SessionStatus, { label: string; cls: string; live?: boolean }> = {
  RUNNING: { label: '监测中', cls: 'text-teal', live: true },
  PAUSED: { label: '已暂停', cls: 'text-ink-3' },
  CREATED: { label: '待开始', cls: 'text-ink-3' },
  FINISHED: { label: '已结束', cls: 'text-ink-3' },
  CANCELLED: { label: '已取消', cls: 'text-ink-3' },
  ERROR: { label: '异常', cls: 'text-err' }
}

export function StatusText({ status }: { status?: SessionStatus | null }) {
  if (!status) return <span className="text-ink-3">—</span>
  const s = STATUS[status] ?? { label: status, cls: 'text-ink-3' }
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[13px]', s.cls)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full bg-current', s.live && 'animate-pulse-dot')} />
      {s.label}
    </span>
  )
}

// ---------------------------------------------------------------- bar
export function Bar({ value, ticks, tone = 'teal' }: { value: number | null | undefined; ticks?: number[]; tone?: 'teal' | 'risk' }) {
  const v = typeof value === 'number' ? Math.max(0, Math.min(100, value)) : 0
  return (
    <div className="relative h-1 w-full bg-g-200">
      <div
        className={clsx('h-full transition-[width] duration-700 ease-out', tone === 'risk' && v >= 60 ? 'bg-risk' : 'bg-teal')}
        style={{ width: `${v}%` }}
      />
      {ticks?.map((t) => (
        <span key={t} className="absolute -top-1 h-3 w-px bg-ink/20" style={{ left: `${t}%` }} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- skeletons (quiet placeholders while data loads)
const BONE = 'animate-pulse rounded-sm bg-rule/70'
export function SkeletonLine({ w = 'w-24', h = 'h-3', className }: { w?: string; h?: string; className?: string }) {
  return <span aria-hidden className={clsx('block', BONE, w, h, className)} />
}
export function SkeletonStats({ cols = 4 }: { cols?: keyof typeof STAT_COLS }) {
  return (
    <div role="status" aria-label="加载中" className={clsx('grid grid-cols-2 gap-x-8 gap-y-6', STAT_COLS[cols])}>
      {Array.from({ length: cols }).map((_, i) => (
        <div key={i}>
          <SkeletonLine w="w-14" h="h-2.5" />
          <SkeletonLine w="w-20" h="h-7" className="mt-3" />
          <SkeletonLine w="w-12" h="h-2.5" className="mt-3" />
        </div>
      ))}
    </div>
  )
}
export function SkeletonChart({ height = 200 }: { height?: number }) {
  return (
    <div role="status" aria-label="加载中" className="relative overflow-hidden" style={{ height }}>
      <span aria-hidden className={clsx('absolute inset-0', BONE)} />
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-rule" />
    </div>
  )
}
export function SkeletonList({ rows = 5, title = false }: { rows?: number; title?: boolean }) {
  return (
    <div role="status" aria-label="加载中">
      {title && <SkeletonLine w="w-28" h="h-3.5" className="mb-4" />}
      <ul className="divide-y divide-rule">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex items-center gap-4 py-3.5">
            <SkeletonLine w="w-10" h="h-2.5" />
            <SkeletonLine w={i % 2 ? 'w-48' : 'w-40'} h="h-3" />
            <SkeletonLine w="w-16" h="h-2.5" className="ml-auto" />
          </li>
        ))}
      </ul>
    </div>
  )
}
/** Whole-page placeholder: heading, stats, a chart and a list — the shape most workspace pages share. */
export function PageSkeleton({ stats = true, chart = true, rows = 5 }: { stats?: boolean; chart?: boolean; rows?: number }) {
  return (
    <div className="space-y-14" role="status" aria-live="polite" aria-label="加载中">
      <div>
        <SkeletonLine w="w-40" h="h-6" />
        <SkeletonLine w="w-64" h="h-3" className="mt-3" />
      </div>
      {stats && <SkeletonStats />}
      {chart && <SkeletonChart height={180} />}
      <SkeletonList rows={rows} title />
    </div>
  )
}

// ---------------------------------------------------------------- states
const ART = {
  // an empty office chair with the patch resting on the seat
  session: (
    <svg viewBox="0 0 120 96" fill="none" stroke={C.teal} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-24 w-[120px]">
      <path d="M34 14h40a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4Z" />
      <path d="M28 56h52a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H28a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3Z" />
      <path d="M54 64v12M34 76h40M54 76l-20 14M54 76l20 14M54 76v14" />
      <rect x="44" y="35" width="28" height="9" rx="3" fill={C.g50} stroke={C.lime} />
      <path d="M48 39.5h.01M52 39.5h.01M56 39.5h.01M60 39.5h.01M64 39.5h.01M68 39.5h.01" stroke={C.teal700} strokeWidth="2" />
      <path d="M8 90h104" stroke={C.g250} />
    </svg>
  ),
  // an unplugged patch with a loose cable
  device: (
    <svg viewBox="0 0 120 96" fill="none" stroke={C.teal} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-24 w-[120px]">
      <rect x="22" y="30" width="56" height="22" rx="6" fill={C.g50} stroke={C.lime} />
      <path d="M32 38h.01M40 38h.01M48 38h.01M56 38h.01M64 38h.01M72 38h.01M32 45h.01M40 45h.01M48 45h.01M56 45h.01M64 45h.01M72 45h.01" stroke={C.teal700} strokeWidth="2" />
      <path d="M78 41h8c6 0 8 6 8 10s-4 10-10 10-10 6-10 12" />
      <path d="M100 30l6-6M104 36h6M98 26v-6" stroke={C.risk} />
      <path d="M8 90h104" stroke={C.g250} />
    </svg>
  ),
  // a flat line waiting to become a curve
  data: (
    <svg viewBox="0 0 120 96" fill="none" stroke={C.teal} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-24 w-[120px]">
      <path d="M16 70V22M16 70h88" stroke={C.g250} />
      <path d="M22 62h22l6-10 6 10h10" />
      <path d="M66 62h30" strokeDasharray="3 4" />
      <circle cx="96" cy="62" r="3" fill={C.g50} />
      <path d="M8 90h104" stroke={C.g250} />
    </svg>
  )
} as const

export function EmptyState({ title, hint, action, art }: { title: string; hint?: React.ReactNode; action?: React.ReactNode; art?: keyof typeof ART }) {
  return (
    <div className={clsx('py-10', art && 'flex flex-col items-start gap-5 md:flex-row md:items-center md:gap-10')}>
      {art && <div className="shrink-0">{ART[art]}</div>}
      <div>
        <p className="text-[15px] text-ink">{title}</p>
        {hint && <p className="mt-1.5 max-w-[460px] text-[13px] leading-relaxed text-ink-3">{hint}</p>}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  )
}

export function LoadingState({ text = '加载中…' }: { text?: string }) {
  return (
    <p className="flex items-center gap-2.5 py-6 text-[13px] text-ink-3">
      <Spinner className="h-3.5 w-3.5 text-teal" />
      {text}
    </p>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-3 py-2 text-[13px] text-err">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="text-ink-3 underline-offset-4 hover:text-ink hover:underline">
          重试
        </button>
      )}
    </p>
  )
}

// ---------------------------------------------------------------- form fields (inputs may have a border)
export const INPUT_CLS =
  'h-9 w-full rounded-lg border border-rule bg-white px-3 text-[14px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-ink/30 disabled:bg-g-100 disabled:text-ink-3'

export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1.5 block text-[12px] text-ink-3">{label}</span>
      {children}
    </label>
  )
}

// ---------------------------------------------------------------- data provenance (dot + text)
export function DataSourceText({ source }: { source?: string | null }) {
  const s = (source || 'UNKNOWN').toUpperCase()
  const [dot, text, label] =
    s === 'REAL'
      ? ['bg-teal', 'text-teal', '真实受试者数据']
      : s === 'SIMULATED'
        ? ['bg-ink/35', 'text-ink-3', '仿真数据 · 非论文复现精度']
        : ['bg-ink/20', 'text-ink-3', '数据来源未标注']
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[12px]', text)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full', dot)} />
      {label}
    </span>
  )
}

// ---------------------------------------------------------------- text tabs / pager
export function TextTabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div data-reveal role="tablist" className="mb-10 flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden gap-7 overflow-x-auto whitespace-nowrap text-[14px]">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={clsx('relative shrink-0 pb-3 transition-colors', value === t.key ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink')}
        >
          {t.label}
          {value === t.key && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-ink" />}
        </button>
      ))}
    </div>
  )
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null
  return (
    <div className="mt-6 flex items-center justify-between text-[13px]">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className="text-ink-3 transition-colors hover:text-ink disabled:text-ink-4">
        ← 上一页
      </button>
      <span className="tabular-nums text-ink-3">
        第 {page} 页，共 {pages} 页
      </span>
      <button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)} className="text-ink-3 transition-colors hover:text-ink disabled:text-ink-4">
        下一页 →
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- confirm dialog (replaces window.confirm)
type ConfirmOpts = { title: string; body?: React.ReactNode; confirmText?: string; danger?: boolean }
type ConfirmReq = ConfirmOpts & { resolve: (ok: boolean) => void }
let pushConfirm: ((r: ConfirmReq) => void) | null = null

/** Ask before an irreversible action. Resolves true on confirm; falls back to window.confirm outside the workspace. */
export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  if (!pushConfirm) return Promise.resolve(window.confirm(opts.title))
  const push = pushConfirm
  return new Promise((resolve) => push({ ...opts, resolve }))
}

export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmReq | null>(null)
  const close = useCallback((ok: boolean) => {
    setReq((r) => {
      r?.resolve(ok)
      return null
    })
  }, [])
  useEffect(() => {
    pushConfirm = (r) => setReq(r)
    return () => {
      pushConfirm = null
    }
  }, [])
  useEffect(() => {
    if (!req) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [req, close])
  if (!req) return null
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/20 px-5 print:hidden" onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-[400px] rounded-2xl bg-white p-6 shadow-[0_24px_60px_-20px_rgba(20,20,20,0.35)]">
        <p id="confirm-title" className="text-[15px] font-medium text-ink">
          {req.title}
        </p>
        {req.body && <p className="mt-2 text-[13px] leading-relaxed text-ink-3">{req.body}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" autoFocus onClick={() => close(false)}>
            取消
          </Button>
          <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
            {req.confirmText ?? '确定'}
          </Button>
        </div>
      </div>
    </div>
  )
}
