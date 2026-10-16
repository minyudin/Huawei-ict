// =============================================================================
// Overview page sections below the hero band: 7-day risk columns, recent sessions table, to-do list and the
// 24-hour activity strip. Workspace idiom (HarmonyOS Sans, no cards, hairlines) — see components/workspace/ui.tsx.
// =============================================================================
'use client'

import Link from 'next/link'
import clsx from 'clsx'
import type { SessionDetail } from '@/lib/types'
import { ArrowLink, RISK_DOT, RiskText, StatusText, riskLevelOf } from '@/components/workspace/ui'
import { clock, sessionHref, sessionName, shortId, timeOf } from '@/components/workspace/context'

const SOURCE_LABEL: Record<string, string> = { SIMULATION: '仿真', DEVICE: '设备', FILE_IMPORT: 'CSV', REPLAY: '回放' }

/** landing-page SectionHeading idiom (numbered lowercase eyebrow over a medium title) in workspace type */
export function OverviewSection({
  id,
  eyebrow,
  title,
  meta,
  actions,
  children,
  className
}: {
  id: string
  eyebrow: string
  title: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section data-reveal className={className}>
      <div className="mb-6 flex items-end justify-between gap-4 border-b border-ink/10 pb-4">
        <div>
          <p className="text-[13px] lowercase tracking-[0.05em] text-ink/50">
            {id} · {eyebrow}
          </p>
          <div className="mt-1 flex items-baseline gap-3">
            <h2 className="text-[22px] font-medium leading-tight text-ink">{title}</h2>
            {meta && <span className="text-[12px] text-ink/45">{meta}</span>}
          </div>
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

const dayKeyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** one column per day: bar height is the day's highest risk score (0–100), colour its level; count underneath */
export function WeekRisk({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i))
  const stats = days.map((d) => {
    const own = sessions.filter((x) => {
      const t = Date.parse(x.startTime || x.createdAt || '')
      return Number.isFinite(t) && dayKeyOf(new Date(t)) === dayKeyOf(d)
    })
    const risks = own.map((x) => x.latestRiskScore).filter((x): x is number => typeof x === 'number')
    const secs = own.reduce((acc, x) => acc + (x.durationSeconds ?? 0), 0)
    return { d, n: own.length, max: risks.length ? Math.max(...risks) : null, secs }
  })
  const HEIGHT = 160
  return (
    <OverviewSection id="05" eyebrow="last seven days" title="近 7 天" meta="柱高为当天最高风险评分，颜色为风险等级">
      <div className="relative" style={{ height: HEIGHT }}>
        {[70, 40].map((t) => (
          <div key={t} className="absolute inset-x-0 flex items-center gap-2" style={{ top: `${(1 - t / 100) * 100}%` }}>
            <span className="w-6 text-right text-[10px] tabular-nums text-ink/35">{t}</span>
            <span className="h-px flex-1 border-t border-dashed border-[#E4E0D6]" />
          </div>
        ))}
        <div className="absolute inset-y-0 left-8 right-0 flex items-end gap-3">
          {stats.map(({ d, n, max }) => {
            const lv = riskLevelOf(null, max)
            const h = max === null ? 0 : Math.max(4, (max / 100) * HEIGHT)
            return (
              <div key={dayKeyOf(d)} className="flex h-full flex-1 flex-col items-center justify-end" title={`${d.getMonth() + 1}/${d.getDate()} · ${n} 次${max !== null ? ` · 最高风险 ${Math.round(max)}` : ''}`}>
                {max !== null && <span className="mb-1 text-[12px] tabular-nums text-ink/70">{Math.round(max)}</span>}
                <span className={clsx('w-full max-w-[40px] rounded-t-sm', max !== null ? (lv ? RISK_DOT[lv] : 'bg-ink/25') : 'bg-[#EAE7DF]')} style={{ height: max !== null ? h : 2 }} />
              </div>
            )
          })}
        </div>
      </div>
      <div className="ml-8 mt-2 flex gap-3">
        {stats.map(({ d, n, secs }, i) => (
          <div key={dayKeyOf(d)} className="flex-1 text-center">
            <p className="text-[12px] text-ink/70">{i === 6 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`}</p>
            <p className="text-[11px] tabular-nums text-ink/40">{n ? `${n} 次 · ${clock(secs)}` : '—'}</p>
          </div>
        ))}
      </div>
    </OverviewSection>
  )
}

// ------------------------------------------------------------------ recent sessions
export function RecentSessions({ sessions }: { sessions: SessionDetail[] }) {
  return (
    <OverviewSection id="06" eyebrow="recent sessions" title="最近会话" actions={<ArrowLink href="/history">全部</ArrowLink>}>
      {sessions.length === 0 ? (
        <p className="py-2 text-[13px] text-ink/45">还没有会话。</p>
      ) : (
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-y border-[#EAE7DF] text-[12px] text-ink/45">
              <th className="py-2 font-normal">会话</th>
              <th className="py-2 font-normal">开始</th>
              <th className="hidden py-2 font-normal sm:table-cell">时长</th>
              <th className="hidden py-2 font-normal sm:table-cell">来源</th>
              <th className="py-2 font-normal">风险</th>
              <th className="py-2 text-right font-normal">状态</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.sessionId} className="border-b border-[#EAE7DF] transition-colors hover:bg-[#F5F3EE]">
                <td className="py-2.5">
                  <Link href={sessionHref(s)} className="text-ink hover:text-teal">
                    {sessionName(s)} <span className="text-ink/40">{shortId(s.sessionId)}</span>
                  </Link>
                </td>
                <td className="py-2.5 tabular-nums text-ink/60">{timeOf(s.startTime || s.createdAt)}</td>
                <td className="hidden py-2.5 tabular-nums text-ink/60 sm:table-cell">{clock(s.durationSeconds)}</td>
                <td className="hidden py-2.5 text-ink/60 sm:table-cell">{SOURCE_LABEL[s.sourceType ?? ''] ?? '—'}</td>
                <td className="py-2.5">
                  <RiskText level={s.latestRiskLevel} score={s.latestRiskScore} />
                </td>
                <td className="py-2.5 text-right">
                  <StatusText status={s.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </OverviewSection>
  )
}

// ------------------------------------------------------------------ to-do
export interface Todo {
  text: string
  href: string
  tone: 'todo' | 'alert'
}

export function TodoList({ items, ready }: { items: Todo[]; ready: boolean }) {
  return (
    <OverviewSection id="07" eyebrow="to-do" title="待办" meta={ready ? (items.length ? `${items.length} 项` : '已就绪') : undefined}>
      <ul>
        {ready && items.length === 0 && (
          <li className="flex items-center gap-2 border-b border-[#EAE7DF] py-2.5 text-[13px] text-ink/60">
            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
            设备、基线和今日监测都已就绪
          </li>
        )}
        {items.map((t) => (
          <li key={t.text} className="border-b border-[#EAE7DF]">
            <Link href={t.href} className="group flex items-center gap-2 py-2.5 text-[13px] text-ink/75 hover:text-ink">
              <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', t.tone === 'alert' ? 'bg-[#B8625C]' : 'bg-ink/30')} />
              <span className="flex-1">{t.text}</span>
              <span className="text-ink/30 transition-colors group-hover:text-teal">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </OverviewSection>
  )
}

// ------------------------------------------------------------------ activity
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export function TodayTimeline({ sessions }: { sessions: SessionDetail[] }) {
  const now = new Date()
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const today = sessions.filter((s) => Date.parse(s.startTime || s.createdAt || '') >= dayStart)
  const pos = (ms: number) => Math.max(0, Math.min(100, ((ms - dayStart) / 86400000) * 100))

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between text-[12px]">
        <span className="text-ink/55">今天</span>
        <span className="text-ink/40">{today.length ? `${today.length} 次监测` : '还没有监测'}</span>
      </div>
      <div className="relative h-8">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#E4E0D6]" />
        {today.map((s) => {
          const start = Date.parse(s.startTime || s.createdAt || '')
          const end = s.status === 'RUNNING' ? now.getTime() : start + (s.durationSeconds ?? 0) * 1000
          const left = pos(start)
          const lv = riskLevelOf(null, s.latestRiskScore)
          return (
            <Link
              key={s.sessionId}
              href={sessionHref(s)}
              title={`${sessionName(s)} ${shortId(s.sessionId)} · ${timeOf(start)}${typeof s.latestRiskScore === 'number' ? ` · 风险 ${Math.round(s.latestRiskScore)}` : ''}`}
              className={clsx(
                'absolute top-1/2 h-3 min-w-[6px] -translate-y-1/2 rounded-full transition-opacity hover:opacity-75',
                lv ? RISK_DOT[lv] : 'bg-ink/25',
                s.status === 'RUNNING' && 'animate-pulse-dot'
              )}
              style={{ left: `${left}%`, width: `${Math.max(pos(end) - left, 0.5)}%` }}
            />
          )
        })}
        <span aria-hidden className="absolute inset-y-0 w-px bg-ink/50" style={{ left: `${pos(now.getTime())}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-ink/35">
        {['0', '6', '12', '18', '24'].map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
    </div>
  )
}

