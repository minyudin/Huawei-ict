'use client'
import clsx from 'clsx'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Database, Inbox, Loader2, RefreshCw, ShieldAlert, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { ApiError, errMsg } from '@/lib/api'
import {
  DISCLAIMER,
  RISK_TEXT,
  STATUS_COLOR,
  STATUS_TEXT,
  isNum,
  riskColor,
  riskLevelOf
} from '@/lib/format'
import type { RiskLevel, SessionStatus } from '@/lib/types'

export function Card({
  title,
  icon,
  actions,
  children,
  className,
  bodyClass,
  eyebrow
}: {
  title?: ReactNode
  icon?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  bodyClass?: string
  eyebrow?: string
}) {
  return (
    <section className={clsx('card', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div>
            {eyebrow && <div className="eyebrow mb-0.5">{eyebrow}</div>}
            <h3 className="card-title">
              {icon}
              {title}
            </h3>
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={clsx('p-5', bodyClass)}>{children}</div>
    </section>
  )
}

export function PageHeader({
  code,
  title,
  subtitle,
  actions
}: {
  code?: string
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {code && <div className="eyebrow mb-2">{code}</div>}
        <h1 className="text-2xl font-light tracking-wide text-white md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-dim">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({
  label,
  value,
  unit,
  hint,
  color,
  className
}: {
  label: ReactNode
  value: ReactNode
  unit?: string
  hint?: ReactNode
  color?: string
  className?: string
}) {
  return (
    <div className={clsx('card px-4 py-3', className)}>
      <div className="text-[11px] uppercase tracking-[0.14em] text-dim">{label}</div>
      <div className="num mt-1 flex items-baseline gap-1 text-2xl font-light text-white" style={color ? { color } : undefined}>
        {value}
        {unit && <span className="text-xs text-dim">{unit}</span>}
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-dim">{hint}</div>}
    </div>
  )
}

export function Badge({ color = '#7d8b90', children, className }: { color?: string; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('badge', className)} style={{ color, borderColor: color + '55', background: color + '14' }}>
      {children}
    </span>
  )
}

export function Dot({ color, pulse }: { color: string; pulse?: boolean }) {
  return (
    <span
      className={clsx('inline-block h-2 w-2 shrink-0 rounded-full', pulse && 'animate-pulse-dot')}
      style={{ background: color, boxShadow: `0 0 8px ${color}` }}
    />
  )
}

export function StatusBadge({ status }: { status?: string | null }) {
  if (!status) return <Badge>—</Badge>
  const c = STATUS_COLOR[status] || '#7d8b90'
  return (
    <Badge color={c}>
      <Dot color={c} pulse={status === 'RUNNING'} />
      {STATUS_TEXT[status as SessionStatus] || status}
    </Badge>
  )
}

export function RiskBadge({ level, score }: { level?: string | null; score?: number | null }) {
  const lv = (level || riskLevelOf(score)) as RiskLevel | null
  if (!lv) return <Badge>无风险数据</Badge>
  return (
    <Badge color={riskColor(lv)}>
      {RISK_TEXT[lv] || lv}
      {isNum(score) && <span className="num">· {Math.round(score)}</span>}
    </Badge>
  )
}

export function DataSourceBadge({ source, large }: { source?: string | null; large?: boolean }) {
  const s = (source || 'UNKNOWN').toUpperCase()
  const color = s === 'REAL' ? '#a6db50' : s === 'SIMULATED' ? '#f5b841' : '#7d8b90'
  const text = s === 'REAL' ? 'REAL · 真实受试者数据' : s === 'SIMULATED' ? 'SIMULATED · 仿真数据（非论文复现精度）' : '数据来源未标注'
  return (
    <span
      className={clsx('badge font-semibold', large && 'px-3 py-1 text-xs')}
      style={{ color, borderColor: color + '88', background: color + '1a' }}
    >
      <Database className="h-3 w-3" />
      {text}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('h-4 w-4 animate-spin', className)} />
}

export function Loading({ text = '加载中…', className }: { text?: string; className?: string }) {
  return (
    <div className={clsx('flex items-center justify-center gap-2 py-10 text-sm text-dim', className)}>
      <Spinner /> {text}
    </div>
  )
}

export function Empty({ text = '暂无数据', hint, className, children }: { text?: string; hint?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <div className={clsx('flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-dim', className)}>
      <Inbox className="h-6 w-6 opacity-60" />
      <div>{text}</div>
      {hint && <div className="max-w-md text-xs text-dim/80">{hint}</div>}
      {children}
    </div>
  )
}

export function ErrorBox({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  if (!error) return null
  const net = error instanceof ApiError && error.isNetwork
  const forbidden = error instanceof ApiError && error.code === 1003
  return (
    <div
      className={clsx(
        'flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/[0.06] text-sm text-[#ffb3bb]',
        compact ? 'px-3 py-2' : 'p-4'
      )}
    >
      {forbidden ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="flex-1">
        <div>{errMsg(error)}</div>
        {net && !compact && <div className="mt-1 text-xs text-dim">前端仅访问 Java 后端（NEXT_PUBLIC_API_BASE），请检查 :8080 是否启动。</div>}
        {error instanceof ApiError && error.code > 0 && !compact && <div className="mt-1 text-[11px] text-dim">code {error.code}</div>}
      </div>
      {onRetry && (
        <button className="btn btn-sm btn-ghost" onClick={onRetry}>
          <RefreshCw className="h-3 w-3" /> 重试
        </button>
      )}
    </div>
  )
}

export function Disclaimer({ className, text = DISCLAIMER }: { className?: string; text?: string }) {
  return (
    <p className={clsx('flex items-center gap-2 text-[11px] text-dim', className)}>
      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-teal" />
      {text}
    </p>
  )
}

export function NeedSession({ text = '请先在顶部选择一个监测 Session' }: { text?: string }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Inbox className="h-8 w-8 text-dim" />
      <div className="text-base text-white">{text}</div>
      <div className="text-sm text-dim">可在顶部「当前 Session」选择器中切换，或到总览页一键开始仿真监测。</div>
      <div className="mt-2 flex gap-2">
        <Link href="/dashboard" className="btn btn-primary">前往总览</Link>
        <Link href="/history" className="btn">历史 Session</Link>
      </div>
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 'max-w-lg'
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  width?: string
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            className={clsx('card w-full', width)}
            initial={{ y: 20, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div className="text-sm font-medium text-white">{title}</div>
              <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  className
}: {
  tabs: { key: K; label: ReactNode }[]
  value: K
  onChange: (k: K) => void
  className?: string
}) {
  return (
    <div className={clsx('inline-flex flex-wrap gap-1 rounded-full border border-line bg-panel p-1', className)}>
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={clsx(
            'relative rounded-full px-4 py-1.5 text-sm transition',
            value === t.key ? 'text-ink' : 'text-soft hover:text-white'
          )}
        >
          {value === t.key && (
            <motion.span layoutId={`tab-${tabs.map((x) => x.key).join('')}`} className="absolute inset-0 rounded-full bg-lime" />
          )}
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm text-dim">
      <button className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</button>
      <span className="num">
        {page} / {pages}
      </span>
      <button className="btn btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页</button>
    </div>
  )
}

export function Sparkline({ values, width = 90, height = 22, color = '#a6db50', max = 1 }: { values: number[]; width?: number; height?: number; color?: string; max?: number }) {
  if (!values.length) return <span className="text-dim">—</span>
  const n = values.length
  const pts = values
    .map((v, i) => `${n === 1 ? width / 2 : (i / (n - 1)) * width},${height - (Math.max(0, Math.min(max, v)) / max) * (height - 2) - 1}`)
    .join(' ')
  return (
    <svg width={width} height={height} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  )
}

export function ProgressBar({ value, max = 100, color = '#a6db50', className }: { value: number | null | undefined; max?: number; color?: string; className?: string }) {
  const v = isNum(value) ? Math.max(0, Math.min(max, value)) : 0
  return (
    <div className={clsx('h-2 w-full overflow-hidden rounded-full bg-white/[0.06]', className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: color, boxShadow: `0 0 12px ${color}66` }}
        animate={{ width: `${(v / max) * 100}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </div>
  )
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.04] py-2 text-sm last:border-0">
      <span className="text-dim">{k}</span>
      <span className="num text-right text-white">{v}</span>
    </div>
  )
}
