'use client'
// Alerts and interventions of one session as a single hairline list, newest first. Risk events and live alerts
// are merged (de-duplicated by risk event); intervention rows can be started / completed in place.
import { useState } from 'react'
import clsx from 'clsx'
import { api, asList, errMsg } from '@/lib/api'
import type { CoachVideo, Intervention, RiskEvent } from '@/lib/types'
import type { LiveAlert } from '@/hooks/useSessionSocket'
import { useApi } from '@/hooks/useApi'
import { timeOf } from './context'

type Row =
  | { kind: 'alert'; key: string; t: number; high: boolean; title: string; text?: string }
  | { kind: 'intervention'; key: string; t: number; iv: Intervention }

const IV_STATUS: Record<string, string> = {
  SUGGESTED: '建议',
  PENDING: '待开始',
  IN_PROGRESS: '进行中',
  STARTED: '进行中',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  EXPIRED: '已过期'
}

export default function SessionEvents({ sessionId, liveAlerts }: { sessionId: string; liveAlerts: LiveAlert[] }) {
  const events = useApi(() => api.sessions.riskEvents(sessionId), [sessionId], { interval: 20000, keepPrevious: true })
  const ivs = useApi(() => api.sessions.interventions(sessionId), [sessionId], { interval: 20000, keepPrevious: true })
  // MetaStudio demonstration videos, one per intervention type (signed OBS URLs, refreshed well within their lifetime)
  const coach = useApi(() => api.coach.videos(), [], { interval: 30 * 60_000, keepPrevious: true })
  const videoOf = new Map(asList<CoachVideo>(coach.data).map((v) => [v.type, v.url]))
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const evs = asList<RiskEvent>(events.data)
  const known = new Set(evs.map((e) => String(e.riskEventId)))
  const rows: Row[] = [
    ...evs.map<Row>((e) => ({
      kind: 'alert',
      key: `e-${e.riskEventId}`,
      t: Date.parse(e.createdAt || e.startTime || '') || e.timestamp || 0,
      high: (e.riskLevel || e.level) === 'HIGH',
      title: e.title || '风险事件',
      text: e.message
    })),
    ...liveAlerts
      .filter((a) => !(a.riskEventId && known.has(String(a.riskEventId))))
      .map<Row>((a) => ({ kind: 'alert', key: `a-${a.id}`, t: a.t, high: a.level === 'HIGH', title: a.title, text: a.message })),
    ...asList<Intervention>(ivs.data).map<Row>((iv) => ({
      kind: 'intervention',
      key: `i-${iv.interventionId}`,
      t: Date.parse(iv.createdAt || iv.startTime || '') || 0,
      iv
    }))
  ]
    .sort((a, b) => b.t - a.t)
    .slice(0, 40)

  const act = async (iv: Intervention, kind: 'start' | 'complete') => {
    setBusy(iv.interventionId)
    setErr(null)
    try {
      if (kind === 'start') await api.interventions.start(iv.interventionId)
      else await api.interventions.complete(iv.interventionId)
      await ivs.reload()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  if (!rows.length) {
    return <p className="py-2 text-[13px] text-ink-3">还没有提醒。风险升高时，提醒和干预建议会出现在这里。</p>
  }

  return (
    <div>
      {err && <p className="pb-3 text-[13px] text-err">{err}</p>}
      <ul className="divide-y divide-rule">
        {rows.map((r) => {
          if (r.kind === 'alert') {
            return (
              <li key={r.key} className="flex items-start gap-4 py-3.5">
                <span className="w-11 shrink-0 pt-px text-[12px] tabular-nums text-ink-3">{timeOf(r.t)}</span>
                <span className={clsx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', r.high ? 'bg-risk' : 'bg-teal')} />
                <div className="min-w-0 flex-1">
                  <p className={clsx('text-[14px]', r.high ? 'text-risk-ink' : 'text-ink')}>{r.title}</p>
                  {r.text && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-3">{r.text}</p>}
                </div>
              </li>
            )
          }
          const status = String(r.iv.status)
          const canStart = status === 'SUGGESTED' || status === 'PENDING'
          const canComplete = status === 'IN_PROGRESS' || status === 'STARTED'
          const video = videoOf.get(String(r.iv.type ?? '').toUpperCase())
          const showVideo = !!video && playing === r.iv.interventionId
          return (
            <li key={r.key} className="flex items-start gap-4 py-3.5">
              <span className="w-11 shrink-0 pt-px text-[12px] tabular-nums text-ink-3">{timeOf(r.t)}</span>
              <span className="mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full border-[1.5px] border-teal" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-ink">
                  {r.iv.title}
                  <span className="ml-2 text-[12px] text-ink-3">干预 · {IV_STATUS[status] ?? status}</span>
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-3">{r.iv.content}</p>
                {showVideo && (
                  <div className="mt-3">
                    <video src={video} controls autoPlay playsInline className="w-full max-w-[420px] rounded-lg bg-ink/5" />
                    <p className="mt-1.5 text-[12px] text-ink-3">数字人动作示范 · 华为云 MetaStudio</p>
                  </div>
                )}
              </div>
              {video && (
                <button
                  type="button"
                  onClick={() => setPlaying(showVideo ? null : r.iv.interventionId)}
                  className="shrink-0 rounded-full px-2 py-1 text-[12px] text-teal transition-colors hover:text-teal-700"
                >
                  {showVideo ? '收起示范' : '看示范'}
                </button>
              )}
              {(canStart || canComplete) && (
                <button
                  type="button"
                  disabled={busy === r.iv.interventionId}
                  onClick={() => void act(r.iv, canStart ? 'start' : 'complete')}
                  className="shrink-0 rounded-full border border-g-300 px-3 py-1 text-[12px] text-ink-2 transition-colors hover:border-teal hover:text-teal disabled:opacity-50"
                >
                  {canStart ? '开始干预' : '完成并复测'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
