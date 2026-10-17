'use client'
// =============================================================================
// 个人基线 (/baseline) — the user's normal state (average of non-fatigue windows) and how far the current
// session drifts from it; BaselineDev_norm in the risk score comes from here. No cards.
//   1 current baseline figures   2 current session vs baseline (diverging bars)   3 rebuild from finished sessions
// =============================================================================
import { useMemo, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { DISCLAIMER, dateTime, duration, fmt, isNum, pct } from '@/lib/format'
import type { BaselineComparison } from '@/lib/types'
import { Button, EmptyState, ErrorState, LoadingState, PageHeading, Section, Spinner, Stat, Stats } from '@/components/workspace/ui'
import LumbarFigure from '@/components/workspace/LumbarFigure'
import { sessionHref, sessionName, shortId } from '@/components/workspace/context'

const ROWS: { key: string; label: string; cmp: keyof BaselineComparison & string; fmt: (v: unknown) => string; unit?: string }[] = [
  { key: 'rms', label: 'RMS 幅值', cmp: 'rmsChangePercent', fmt: (v) => fmt(v, 3), unit: 'mV' },
  { key: 'mdf', label: '中值频率 MDF', cmp: 'mdfChangePercent', fmt: (v) => fmt(v, 1), unit: 'Hz' },
  { key: 'multiPeakRatio', label: '多峰比例', cmp: 'multiPeakChangePercent', fmt: (v) => pct(v) },
  { key: 'symmetryIndex', label: '左右对称性', cmp: 'symmetryChangePercent', fmt: (v) => pct(v, 0) }
]

function signed(v: number) {
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
}

function Comparison({
  data,
  current,
  base
}: {
  data: BaselineComparison | null | undefined
  current: Record<string, number | undefined>
  base: Record<string, number | undefined>
}) {
  const values = ROWS.map((r) => data?.[r.cmp]).filter(isNum)
  const scale = Math.max(30, ...values.map((v) => Math.abs(v)))
  return (
    <div>
      <div className="grid grid-cols-[120px_88px_88px_1fr_72px] gap-5 pb-2 text-[12px] text-ink/45 max-md:hidden">
        <span>指标</span>
        <span className="text-right">当前</span>
        <span className="text-right">基线</span>
        <span className="text-center">偏离</span>
        <span className="text-right">变化</span>
      </div>
      <ul className="divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
        {ROWS.map((r) => {
          const v = data?.[r.cmp]
          const has = isNum(v)
          const w = has ? (Math.min(Math.abs(v), scale) / scale) * 50 : 0
          return (
            <li key={r.key} className="grid grid-cols-[1fr_72px] items-center gap-x-5 gap-y-2 py-3.5 text-[14px] md:grid-cols-[120px_88px_88px_1fr_72px]">
              <span className="text-ink/70">{r.label}</span>
              <span className="text-right tabular-nums text-ink max-md:hidden">
                {r.fmt(current[r.key])}
                {r.unit && isNum(current[r.key]) && <span className="ml-1 text-[12px] text-ink/45">{r.unit}</span>}
              </span>
              <span className="text-right tabular-nums text-ink/60 max-md:hidden">{r.fmt(base[r.key])}</span>
              <span className="relative h-1.5 bg-[#ECE9E1] max-md:order-last max-md:col-span-2">
                <span aria-hidden className="absolute -top-1 left-1/2 h-3.5 w-px bg-ink/25" />
                {has && (
                  <span
                    className={clsx('absolute top-0 h-full', Math.abs(v) >= 10 ? 'bg-[#2F7F78]' : 'bg-teal')}
                    style={v >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
                  />
                )}
              </span>
              <span className={clsx('text-right tabular-nums', has && Math.abs(v) >= 10 ? 'font-medium text-ink' : 'text-ink/70')}>{has ? signed(v) : '—'}</span>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-[12px] text-ink/45">偏离超过 ±10% 以深青标出。中值频率下降、多峰比例上升，通常提示腰部肌肉进入疲劳。</p>
    </div>
  )
}

export default function BaselinePage() {
  const { user } = useAuth()
  const { sessionId, session } = useCurrentSession()
  const uid = user?.userId
  const baseline = useApi(() => (uid ? api.users.baseline(uid) : null), [uid])
  const finished = useApi(() => (uid ? api.sessions.list({ page: 1, pageSize: 50, status: 'FINISHED', userId: uid }) : null), [uid])
  const comp = useApi(() => (sessionId ? api.sessions.baselineComparison(sessionId) : null), [sessionId, baseline.data?.baselineId], {
    interval: session?.status === 'RUNNING' ? 10000 : 0
  })
  const latest = useApi(() => (sessionId ? api.sessions.analysisLatest(sessionId) : null), [sessionId])
  const realtime = useApi(() => (sessionId ? api.sessions.realtime(sessionId).catch(() => null) : null), [sessionId])
  const [picked, setPicked] = useState<string[]>([])
  const [building, setBuilding] = useState(false)
  const [buildMsg, setBuildMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const current: Record<string, number | undefined> = useMemo(
    () => ({ ...(latest.data?.features || {}), ...(realtime.data?.features || {}) }),
    [latest.data, realtime.data]
  )
  const b = baseline.data
  const bm = (b?.metrics || {}) as Record<string, number | undefined>
  const records = finished.data?.records ?? []
  const allPicked = records.length > 0 && picked.length === records.length

  const build = async () => {
    if (!uid || picked.length === 0) return
    setBuilding(true)
    setBuildMsg(null)
    try {
      await api.users.buildBaseline(uid, { sessionIds: picked, strategy: 'AVERAGE_NORMAL_WINDOWS' })
      setBuildMsg({ ok: true, text: `已用 ${picked.length} 次会话重新建立基线。` })
      setPicked([])
      await baseline.reload()
      void comp.reload()
    } catch (e) {
      setBuildMsg({ ok: false, text: errMsg(e) })
    } finally {
      setBuilding(false)
    }
  }

  return (
    <div className="space-y-14">
      <PageHeading title="个人基线" subtitle="以你自己非疲劳状态的平均值为参照，衡量当前肌电偏离了多少；风险评分中的基线偏离项就来自这里。" />

      <Section
        title="当前基线"
        meta={b ? `第 ${b.version} 版` : undefined}
      >
        {baseline.loading && !b && <LoadingState />}
        {baseline.error && !b && <ErrorState message={baseline.error.message} onRetry={baseline.reload} />}
        {!baseline.loading && !baseline.error && !b && (
          <EmptyState title="还没有建立个人基线" hint="在下方勾选几次状态正常、已经结束的会话，用它们建立基线。" />
        )}
        {b && (
          <>
            <div className="flex items-start gap-10">
            <div className="min-w-0 flex-1">
            <Stats cols={5}>
              <Stat label="RMS 幅值" value={fmt(b.metrics.rms, 3)} unit="mV" />
              <Stat label="中值频率 MDF" value={fmt(b.metrics.mdf, 1)} unit="Hz" />
              <Stat label="多峰比例" value={pct(b.metrics.multiPeakRatio)} />
              <Stat label="左右对称性" value={pct(b.metrics.symmetryIndex, 0)} />
              <Stat label="基线疲劳概率" value={pct(b.metrics.fatigueProbability)} />
            </Stats>
            <p className="mt-6 text-[12px] text-ink/45">
              建立于 {dateTime(b.createdAt)} · 取非疲劳窗口平均
              {b.sessionIds?.length ? ` · 来自 ${b.sessionIds.length} 次会话` : ''}
            </p>
            </div>
            <LumbarFigure level="LOW" label="基线 = 不疲劳时的你" className="-mt-4 hidden w-[112px] shrink-0 lg:block" />
            </div>
          </>
        )}
      </Section>

      <Section
        title="当前会话与基线对比"
        meta={sessionId ? `会话 ${shortId(sessionId)}${session?.status === 'RUNNING' ? ' · 每 10 秒更新' : ''}` : undefined}
      >
        {!sessionId ? (
          <p className="text-[13px] text-ink/45">
            还没有选择会话。从左栏打开一次会话，或
            <Link href="/history" className="mx-1 text-ink/70 underline-offset-4 hover:text-ink hover:underline">
              在会话记录里选一次
            </Link>
            。
          </p>
        ) : !b ? (
          <p className="text-[13px] text-ink/45">建立基线后才能对比。</p>
        ) : comp.error && !comp.data ? (
          <ErrorState message={comp.error.message} onRetry={comp.reload} />
        ) : comp.loading && !comp.data ? (
          <LoadingState />
        ) : (
          <Comparison data={comp.data} current={current} base={bm} />
        )}
      </Section>

      <Section
        title="重新建立基线"
        meta="选择状态正常、已经结束的会话"
        actions={
          records.length > 0 && (
            <button
              type="button"
              onClick={() => setPicked(allPicked ? [] : records.map((s) => String(s.sessionId)))}
              className="text-[13px] text-ink/55 transition-colors hover:text-ink"
            >
              {allPicked ? '全部取消' : '全选'}
            </button>
          )
        }
      >
        {finished.error && !finished.data && <ErrorState message={finished.error.message} onRetry={finished.reload} />}
        {finished.loading && !finished.data && <LoadingState />}
        {finished.data && records.length === 0 && <p className="text-[13px] text-ink/45">还没有已结束的会话。完成一次监测后再来建立基线。</p>}
        {records.length > 0 && (
          <ul className="max-h-[360px] divide-y divide-[#EAE7DF] overflow-y-auto border-y border-[#EAE7DF]">
            {records.map((s) => {
              const id = String(s.sessionId)
              const on = picked.includes(id)
              return (
                <li key={id}>
                  <label className="flex cursor-pointer items-center gap-4 px-3 py-3 text-[13px] transition-colors hover:bg-[#F5F3EE]">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-[#50B9AF]"
                      checked={on}
                      onChange={() => setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
                    />
                    <span className="flex-1 text-[14px] text-ink">
                      {sessionName(s)}
                      <span className="ml-2 text-[13px] tabular-nums text-ink/40">{shortId(id)}</span>
                    </span>
                    <span className="tabular-nums text-ink/45">{dateTime(s.startTime).slice(5, 16)}</span>
                    <span className="w-20 text-right tabular-nums text-ink/60">{duration(s.durationSeconds)}</span>
                    <Link
                      href={sessionHref(s)}
                      onClick={(e) => e.stopPropagation()}
                      className="text-ink/35 transition-colors hover:text-ink"
                    >
                      报告
                    </Link>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
        {records.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Button disabled={!picked.length || building} onClick={build}>
              {building && <Spinner className="h-3.5 w-3.5" />}
              {picked.length ? `用 ${picked.length} 次会话建立基线` : '建立基线'}
            </Button>
            {buildMsg && <span className={clsx('text-[13px]', buildMsg.ok ? 'text-ink/60' : 'text-[#9E4A44]')}>{buildMsg.text}</span>}
          </div>
        )}
      </Section>

      <p className="text-[12px] text-ink/35">{DISCLAIMER}</p>
    </div>
  )
}
