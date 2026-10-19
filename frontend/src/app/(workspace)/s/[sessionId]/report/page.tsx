'use client'
// =============================================================================
// Session · 报告 (/s/[sessionId]/report) — a report you can read, no cards:
//   1 one-sentence summary (duration · when fatigue began · time at high risk)
//   2 key figures            3 the three fatigue stages as one bar
//   4 risk evolution with alert / intervention marks
//   5 key findings (01, 02 …)  6 against the personal baseline  7 intervention effect
//   8 AI interpretation (on demand)  9 print / export PDF (only the report prints)
// Finished sessions open here by default.
// =============================================================================
import { useState } from 'react'
import clsx from 'clsx'
import LumbarFigure from '@/components/workspace/LumbarFigure'
import { SkeletonChart, SkeletonLine, SkeletonList, SkeletonStats, riskLevelOf } from '@/components/workspace/ui'
import { api, asList, errMsg } from '@/lib/api'
import type { BaselineChangeKey, BaselineComparison, FatigueStage, FatigueTimelinePoint, Intervention, RiskEvent, SessionReport } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession } from '@/context/SessionContext'
import { pct } from '@/lib/format'
import { ArrowLink, Button, ErrorState, LoadingState, Section, Spinner, Stat, Stats } from '@/components/workspace/ui'
import RiskChart from '@/components/workspace/RiskChart'
import Typewriter from '@/components/workspace/Typewriter'
import { buildMarkers } from '@/components/workspace/marks'
import { clock, spoken, timeOf } from '@/components/workspace/context'

// ---------------------------------------------------------------- helpers
type StageN = 1 | 2 | 3
const STAGE_N: Partial<Record<FatigueStage, StageN>> = {
  NORMAL: 1,
  STABLE: 1,
  MILD_FATIGUE: 2,
  FATIGUE_ACCUMULATION: 2,
  HIGH_RISK: 3
}
const STAGE_META: Record<StageN, { label: string; tone: string }> = {
  1: { label: '非疲劳', tone: 'bg-[#CFEBE5]' },
  2: { label: '疲劳累积', tone: 'bg-teal' },
  3: { label: '过度疲劳', tone: 'bg-[#B8625C]' }
}

function headline(r: SessionReport) {
  const parts = [`这次久坐持续 ${spoken(r.durationSeconds)}`]
  parts.push(
    typeof r.fatigueStartSecond === 'number'
      ? `第 ${Math.max(1, Math.round(r.fatigueStartSecond / 60))} 分钟进入疲劳累积期`
      : '全程没有进入疲劳累积期'
  )
  parts.push(r.highRiskDurationSeconds > 0 ? `高风险共 ${spoken(r.highRiskDurationSeconds)}` : '没有出现高风险')
  return `${parts.join('，')}。`
}

/** contiguous stage segments over elapsed time */
function stageSegments(points: FatigueTimelinePoint[]) {
  const pts = [...points].sort((a, b) => a.elapsedSecond - b.elapsedSecond)
  const segs: { n: StageN; from: number; to: number }[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const n = STAGE_N[pts[i].stage] ?? 1
    const from = pts[i].elapsedSecond
    const to = pts[i + 1].elapsedSecond
    const last = segs[segs.length - 1]
    if (last && last.n === n) last.to = to
    else segs.push({ n, from, to })
  }
  return segs
}

const CHANGE_ROWS: { key: BaselineChangeKey; label: string }[] = [
  { key: 'rmsChangePercent', label: 'RMS 幅值' },
  { key: 'mdfChangePercent', label: '中值频率 MDF' },
  { key: 'multiPeakChangePercent', label: '多峰比例' },
  { key: 'symmetryChangePercent', label: '左右对称性' }
]

// ---------------------------------------------------------------- blocks
function StageBar({ points }: { points: FatigueTimelinePoint[] }) {
  const segs = stageSegments(points)
  if (!segs.length) return <p className="text-[13px] text-ink/45">还没有疲劳阶段数据。</p>
  const t0 = segs[0].from
  const total = segs[segs.length - 1].to - t0 || 1
  const sum: Record<StageN, number> = { 1: 0, 2: 0, 3: 0 }
  segs.forEach((s) => (sum[s.n] += s.to - s.from))
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full">
        {segs.map((s, i) => (
          <span
            key={i}
            title={`${STAGE_META[s.n].label} · ${clock(s.from)} – ${clock(s.to)}`}
            className={STAGE_META[s.n].tone}
            style={{ width: `${((s.to - s.from) / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] tabular-nums text-ink/35">
        <span>{clock(t0)}</span>
        <span>{clock(t0 + total)}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
        {([1, 2, 3] as StageN[]).map((n) => (
          <span key={n} className="flex items-center gap-2 text-ink/70">
            <span className={clsx('h-2 w-2 rounded-full', STAGE_META[n].tone)} />
            {STAGE_META[n].label}
            <span className="tabular-nums text-ink">{sum[n] > 0 ? spoken(sum[n]) : '—'}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function BaselineRows({ data }: { data: BaselineComparison | null | undefined }) {
  if (!data || CHANGE_ROWS.every((r) => typeof data[r.key] !== 'number')) {
    return (
      <div className="flex flex-wrap items-center gap-4 text-[13px] text-ink/50">
        还没有个人基线，无法对比。
        <ArrowLink href="/baseline">建立个人基线</ArrowLink>
      </div>
    )
  }
  const values = CHANGE_ROWS.map((r) => data[r.key]).filter((v): v is number => typeof v === 'number')
  const scale = Math.max(30, ...values.map((v) => Math.abs(v)))
  return (
    <div>
      <ul className="divide-y divide-rule border-y border-rule">
        {CHANGE_ROWS.map((r) => {
          const v = data[r.key]
          const has = typeof v === 'number'
          const w = has ? (Math.min(Math.abs(v as number), scale) / scale) * 50 : 0
          return (
            <li key={String(r.key)} className="grid grid-cols-[120px_1fr_72px] items-center gap-5 py-3.5 text-[14px]">
              <span className="text-ink/70">{r.label}</span>
              <span className="relative h-1.5 bg-[#ECE9E1]">
                <span aria-hidden className="absolute -top-1 left-1/2 h-3.5 w-px bg-ink/25" />
                {has && (
                  <span
                    className="absolute top-0 h-full bg-teal"
                    style={(v as number) >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
                  />
                )}
              </span>
              <span className="text-right tabular-nums text-ink">
                {has ? `${(v as number) > 0 ? '+' : ''}${(v as number).toFixed(1)}%` : '—'}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-[12px] text-ink/45">中值频率下降、多峰比例上升，通常提示腰部肌肉进入疲劳。</p>
    </div>
  )
}

function ExportActions({ id }: { id: string }) {
  const [busy, setBusy] = useState<'w' | 'r' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const run = async (k: 'w' | 'r') => {
    setBusy(k)
    setErr(null)
    setNote(null)
    try {
      if (k === 'w') await api.sessions.exportWindows(id)
      else {
        // keep the CSV under ~100 MB: ~11 bytes per value
        const m = await api.sessions.emgMetadata(id)
        const bytes = (m.sampleCount || 0) * ((m.channels?.length || 1) * 11 + 10)
        const ds = Math.max(1, Math.ceil(bytes / 100e6))
        await api.sessions.exportRaw(id, ds)
        if (ds > 1) setNote(`原始信号较长，已按每 ${ds} 个点取平均降采样导出（${Math.round(m.samplingRate / ds)} Hz）。`)
      }
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="flex shrink-0 flex-col items-start gap-2 md:items-end print:hidden">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => void run('w')} disabled={busy !== null} title="每个分析窗口的特征、疲劳概率和风险评分">
          {busy === 'w' && <Spinner className="h-3 w-3" />}窗口特征 CSV
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void run('r')} disabled={busy !== null} title="按采样率保存的各通道原始肌电信号">
          {busy === 'r' && <Spinner className="h-3 w-3" />}原始信号 CSV
        </Button>
        <Button variant="secondary" size="sm" onClick={() => window.print()} disabled={busy !== null}>
          打印 / PDF
        </Button>
      </div>
      {err && <p className="text-[12px] text-[#9E4A44]">{err}</p>}
      {note && <p className="max-w-[360px] text-[12px] text-ink/45 md:text-right">{note}</p>}
    </div>
  )
}

function EffectRow({ iv }: { iv: Intervention }) {
  const cmp = useApi(() => api.interventions.comparison(iv.interventionId), [iv.interventionId])
  const b = cmp.data?.before
  const a = cmp.data?.after
  const delta = typeof b?.riskScore === 'number' && typeof a?.riskScore === 'number' ? a.riskScore - b.riskScore : null
  const bw = cmp.data?.beforeWindows ?? 0
  const aw = cmp.data?.afterWindows ?? 0
  const few = bw < 3 || aw < 3
  return (
    <li className="grid gap-2 py-4 md:grid-cols-[1fr_auto] md:items-center md:gap-8">
      <div>
        <p className="text-[14px] text-ink">{iv.title}</p>
        <p className="mt-0.5 text-[12px] text-ink/45">
          {timeOf(iv.completedAt || iv.endTime || iv.createdAt)} 完成{iv.durationMinutes ? ` · ${iv.durationMinutes} 分钟` : ''}
        </p>
      </div>
      {cmp.loading && !cmp.data ? (
        <Spinner className="h-3.5 w-3.5 text-teal" />
      ) : cmp.data ? (
        <div className="flex flex-wrap gap-x-8 gap-y-1 text-[13px] tabular-nums">
          <span className="text-ink/55">
            风险 <span className="text-ink">{Math.round(b?.riskScore ?? 0)} → {Math.round(a?.riskScore ?? 0)}</span>
            {delta !== null && (
              <span className={clsx('ml-2', delta < 0 ? 'text-teal' : 'text-ink/45')}>
                {delta > 0 ? '+' : ''}
                {Math.round(delta)}
              </span>
            )}
          </span>
          <span className="text-ink/55">
            疲劳概率 <span className="text-ink">{pct(b?.fatigueProbability, 0)} → {pct(a?.fatigueProbability, 0)}</span>
          </span>
          <span
            className={clsx('basis-full text-[12px] md:text-right', few ? 'text-[#9E4A44]/80' : 'text-ink/40')}
            title="干预前取开始前 60 秒内的有效窗口；干预后取完成后 60 秒内的有效窗口"
          >
            样本：干预前 {bw} 个窗口 · 干预后 {aw} 个窗口
            {cmp.data.afterSource === 'LATEST_AVAILABLE' ? '（取最近的窗口）' : ''}
            {few ? ' · 样本较少，仅供参考' : ''}
          </span>
        </div>
      ) : (
        <span className="text-[12px] text-ink/40">暂无对比数据</span>
      )}
    </li>
  )
}

function AiInterpretation({ id }: { id: string }) {
  const [text, setText] = useState<string | null>(null)
  const [meta, setMeta] = useState<{ by?: string; disclaimer?: string }>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await api.sessions.aiReport(id)
      setText(r.text)
      setMeta({ by: r.generatedBy, disclaimer: r.disclaimer })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section
      title="AI 解读"
      actions={
        <Button variant="secondary" size="sm" onClick={() => void run()} disabled={busy} className="print:hidden">
          {busy ? <Spinner className="h-3 w-3" /> : null}
          {text ? '重新生成' : '生成 AI 解读'}
        </Button>
      }
    >
      {err && <ErrorState message={err} onRetry={() => void run()} />}
      {busy ? (
        <LoadingState text="正在生成 AI 解读，约需 30–40 秒…" />
      ) : text ? (
        <div>
          <Typewriter text={text} className="whitespace-pre-wrap text-[15px] leading-[1.85] text-ink/85" />
          <p className="mt-3 text-[12px] text-ink/40">
            {meta.by === 'HUAWEI_LLM' ? '由华为云提供服务 · ' : ''}
            {meta.disclaimer || '仅供健康管理参考，不作为诊断依据。'}
          </p>
        </div>
      ) : (
        !err && <p className="text-[13px] text-ink/45">用通俗的话总结这次监测。也可以在右侧助手里继续追问。</p>
      )}
    </Section>
  )
}

// ---------------------------------------------------------------- page
export default function SessionReportPage({ params }: { params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, session: current } = useCurrentSession()
  const session = sessionId === id && current?.sessionId === id ? current : null
  const ongoing = session?.status === 'RUNNING' || session?.status === 'PAUSED'
  const poll = { interval: ongoing ? 20000 : 0, keepPrevious: true }

  const report = useApi(() => api.sessions.report(id), [id], poll)
  const fatigue = useApi(() => api.sessions.fatigueTimeline(id), [id], poll)
  const baseline = useApi(() => api.sessions.baselineComparison(id), [id])
  const events = useApi(() => api.sessions.riskEvents(id), [id], poll)
  const ivs = useApi(() => api.sessions.interventions(id), [id], poll)

  const r = report.data
  const points = asList<FatigueTimelinePoint>(fatigue.data).filter((p) => typeof p.elapsedSecond === 'number')
  const sorted = [...points].sort((a, b) => a.elapsedSecond - b.elapsedSecond)
  const evs = asList<RiskEvent>(events.data)
  const interventions = asList<Intervention>(ivs.data)

  const markers = buildMarkers(sorted, evs, interventions)
  const completed = interventions.filter((iv) => String(iv.status) === 'COMPLETED')

  if (report.error && !r) return <ErrorState message={report.error.message} onRetry={report.reload} />
  if (!r)
    return (
      <div className="space-y-14">
        <SkeletonLine w="w-3/4" h="h-7" />
        <SkeletonStats cols={5} />
        <SkeletonChart height={160} />
        <SkeletonList rows={6} title />
      </div>
    )

  return (
    <div className="space-y-14">
      {/* 1 summary */}
      <div data-reveal className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-6">
          <LumbarFigure level={riskLevelOf(null, r.maxRisk ?? null)} className="hidden w-[88px] shrink-0 sm:block print:block" />
          <div className="max-w-[640px]">
          <p className="text-[26px] leading-[1.45] text-ink">{headline(r)}</p>
          <p className="mt-2 text-[13px] text-ink/45">
            {r.startTime ? new Date(r.startTime).toLocaleString('zh-CN', { hour12: false }) : '—'}
            {r.endTime ? ` 至 ${timeOf(r.endTime)}` : ongoing ? ' · 仍在进行，报告会随监测更新' : ''}
          </p>
          </div>
        </div>
        <ExportActions id={id} />
      </div>

      {/* 2 key figures */}
      <Stats cols={5}>
        <Stat label="时长" value={Math.round((r.durationSeconds ?? 0) / 60)} unit="分钟" />
        <Stat label="平均风险" value={Math.round(r.averageRisk ?? 0)} />
        <Stat label="最高风险" value={Math.round(r.maxRisk ?? 0)} tone={(r.maxRisk ?? 0) >= 60 ? 'alert' : 'default'} />
        <Stat
          label="高风险时长"
          value={(r.highRiskDurationSeconds ?? 0) < 60 ? Math.round(r.highRiskDurationSeconds ?? 0) : Math.round((r.highRiskDurationSeconds ?? 0) / 60)}
          unit={(r.highRiskDurationSeconds ?? 0) < 60 ? '秒' : '分钟'}
        />
        <Stat label="平均疲劳概率" value={pct(r.averageFatigueProbability, 0)} />
      </Stats>

      {/* 3 stages */}
      <Section title="疲劳阶段">
        <StageBar points={points} />
      </Section>

      {/* 4 risk evolution */}
      <Section
        title="风险演化"
        meta={
          markers.length ? (
            <span className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal" />提醒</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-[#2F7F78]" />干预</span>
            </span>
          ) : undefined
        }
      >
        <RiskChart points={sorted.map((p) => ({ x: p.elapsedSecond, y: p.riskScore }))} markers={markers} xLabel={clock} height={240} />
      </Section>

      {/* 5 key findings */}
      {!!r.keyFindings?.length && (
        <Section title="关键发现">
          <ol className="space-y-4">
            {r.keyFindings.map((f, i) => (
              <li key={i} className="grid grid-cols-[32px_1fr] gap-3 text-[15px] leading-relaxed">
                <span className="pt-0.5 text-[13px] tabular-nums text-teal">{String(i + 1).padStart(2, '0')}</span>
                <span className="text-ink/85">{f}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {/* 6 baseline */}
      <Section title="与个人基线对比">
        <BaselineRows data={baseline.data} />
      </Section>

      {/* 7 interventions */}
      <Section title="干预效果" meta={interventions.length ? `${completed.length} / ${interventions.length} 次完成` : undefined}>
        {completed.length ? (
          <ul className="divide-y divide-rule border-y border-rule">
            {completed.map((iv) => (
              <EffectRow key={iv.interventionId} iv={iv} />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-ink/45">这次会话没有完成的干预。</p>
        )}
      </Section>

      {/* 8 AI */}
      <AiInterpretation id={id} />

      <p className="text-[12px] text-ink/35">本报告由 MyoGuard 自动生成，仅供健康管理参考，不作为临床诊断依据。</p>
    </div>
  )
}
