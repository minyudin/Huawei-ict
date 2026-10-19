'use client'
// =============================================================================
// Session · 分析 (/s/[sessionId]/analysis) — for people who want to dig in, no cards:
//   1 summary figures (windows, average / peak fatigue probability, when fatigue began)
//   2 fatigue probability per window + a strip of each window's verdict
//   3 features over time — one row each: name · sparkline · current value · change since the start
//   4 signal quality over time + a 12-electrode × time heat map (where contact dropped, and when)
//   5 the analysis windows as a list ("load more")
// Replaces the classic signal-quality and fatigue-evolution pages.
// =============================================================================
import { useState } from 'react'
import clsx from 'clsx'
import MdfShift from '@/components/workspace/MdfShift'
import Spectrogram from '@/components/workspace/Spectrogram'
import { api, asList } from '@/lib/api'
import type { AnalysisWindow, FatigueLabel, SignalQualityPoint } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession } from '@/context/SessionContext'
import { PATCH_CHANNELS } from '@/lib/channels'
import { pct } from '@/lib/format'
import { ErrorState, LoadingState, Section, SkeletonChart, SkeletonList, SkeletonStats, Stat, Stats } from '@/components/workspace/ui'
import TrendChart from '@/components/workspace/TrendChart'
import { clock } from '@/components/workspace/context'

const LABEL: Record<FatigueLabel, { text: string; tone: string }> = {
  NORMAL: { text: '正常', tone: 'bg-[#CFEBE5]' },
  MILD_FATIGUE: { text: '轻度疲劳', tone: 'bg-teal' },
  FATIGUE: { text: '疲劳', tone: 'bg-[#2F7F78]' },
  SEVERE_FATIGUE: { text: '重度疲劳', tone: 'bg-[#B8625C]' }
}

const FEATURES: { key: string; label: string; fmt: (v: number) => string }[] = [
  { key: 'rms', label: 'RMS 幅值', fmt: (v) => v.toFixed(3) },
  { key: 'mdf', label: '中值频率 MDF', fmt: (v) => `${v.toFixed(1)} Hz` },
  { key: 'multiPeakRatio', label: '多峰比例', fmt: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'psa5to10', label: '5–10 Hz 功率', fmt: (v) => v.toFixed(3) },
  { key: 'symmetryIndex', label: '对称指数', fmt: (v) => v.toFixed(2) }
]

const PAGE = 20
const sec = (w: AnalysisWindow) => (typeof w.windowStartMs === 'number' ? w.windowStartMs / 1000 : 0)

function sqiTone(v?: number) {
  if (typeof v !== 'number') return 'bg-[#ECE9E1]'
  if (v >= 70) return 'bg-teal'
  if (v >= 40) return 'bg-[#BFE3DA]'
  return 'bg-[#E3B8B2]'
}

/** a sparkline with no text, stretched to its box */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="block h-7 text-[12px] leading-7 text-ink/30">—</span>
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(2)} ${(28 - ((v - min) / span) * 24 - 2).toFixed(2)}`).join(' ')
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="block h-7 w-full" aria-hidden>
      <path d={d} fill="none" stroke="#50B9AF" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

/** 12 electrodes × time, averaged into at most 72 columns */
function ElectrodeHeatmap({ points }: { points: SignalQualityPoint[] }) {
  const withPer = points.filter((p) => p.perChannel && Object.keys(p.perChannel).length)
  if (!withPer.length) return <p className="text-[13px] text-ink/45">没有逐电极的质量数据。</p>
  const cols = Math.min(72, withPer.length)
  const per = withPer.length / cols
  const grid = PATCH_CHANNELS.map((ch) =>
    Array.from({ length: cols }, (_, c) => {
      const slice = withPer.slice(Math.floor(c * per), Math.max(Math.floor((c + 1) * per), Math.floor(c * per) + 1))
      const vals = slice.map((p) => p.perChannel?.[ch]?.sqi).filter((v): v is number => typeof v === 'number')
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined
    })
  )
  const t0 = withPer[0].elapsedSecond
  const t1 = withPer[withPer.length - 1].elapsedSecond
  return (
    <div>
      <div className="space-y-[3px]">
        {PATCH_CHANNELS.map((ch, r) => (
          <div key={ch} className={clsx('grid grid-cols-[40px_1fr] items-center gap-3', r === 6 && 'pt-2')}>
            <span className="text-[11px] tabular-nums text-ink/40">{ch}</span>
            <div className="flex gap-px">
              {grid[r].map((v, c) => (
                <span key={c} title={typeof v === 'number' ? `${ch} · SQI ${Math.round(v)}` : `${ch} · 无数据`} className={clsx('h-2.5 flex-1', sqiTone(v))} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-[40px_1fr] gap-3 text-[11px] tabular-nums text-ink/35">
        <span />
        <span className="flex justify-between">
          <span>{clock(t0)}</span>
          <span>{clock(t1)}</span>
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-ink/45">
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 bg-teal" />良好 ≥ 70</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 bg-[#BFE3DA]" />一般 40–70</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 bg-[#E3B8B2]" />较差 &lt; 40</span>
        <span>CH1–6 左侧 · CH7–12 右侧</span>
      </div>
    </div>
  )
}

export default function SessionAnalysisPage({ params }: { params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, session: current } = useCurrentSession()
  const session = sessionId === id && current?.sessionId === id ? current : null
  const ongoing = session?.status === 'RUNNING' || session?.status === 'PAUSED'
  const poll = { interval: ongoing ? 15000 : 0, keepPrevious: true }

  const windows = useApi(
    () =>
      api.sessions.analysis(id, { page: 1, pageSize: 1 }).then((head) => {
        const pages = Math.max(1, Math.ceil((head?.total ?? 0) / 500))
        return Promise.all(
          [pages - 1, pages].filter((n) => n >= 1).map((n) => api.sessions.analysis(id, { page: n, pageSize: 500 }))
        ).then((parts) => parts.flatMap((x) => asList<AnalysisWindow>(x)))
      }),
    [id],
    poll
  )
  const summary = useApi(() => api.sessions.analysisSummary(id), [id], poll)
  const quality = useApi(() => api.sessions.signalQualityTimeline(id), [id], poll)
  const [shown, setShown] = useState(PAGE)

  const ws = [...asList<AnalysisWindow>(windows.data)].sort((a, b) => sec(a) - sec(b))
  const sum = summary.data
  const qMeta = (quality.data && !Array.isArray(quality.data) ? quality.data : {}) as { averageSqi?: number; lowConfidenceWindows?: number }
  const qPoints = [...asList<SignalQualityPoint>(quality.data)]
    .filter((p) => typeof p.elapsedSecond === 'number')
    .sort((a, b) => (a.elapsedSecond ?? 0) - (b.elapsedSecond ?? 0))

  if (windows.error && !windows.data) return <ErrorState message={windows.error.message} onRetry={windows.reload} />
  if (!windows.data)
    return (
      <div className="space-y-14">
        <SkeletonStats />
        <SkeletonChart height={200} />
        <SkeletonList rows={5} title />
      </div>
    )

  const total = ws.length ? sec(ws[ws.length - 1]) - sec(ws[0]) || 1 : 1
  const recent = [...ws].reverse()
  const mdfs = ws.map((w) => w.features?.mdf).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)

  return (
    <div className="space-y-14">
      {/* 1 summary */}
      <Stats>
        <Stat label="分析窗口" value={sum?.windowCount ?? ws.length} unit="个" />
        <Stat label="平均疲劳概率" value={pct(sum?.averageFatigueProbability, 0)} />
        <Stat label="最高疲劳概率" value={pct(sum?.maxFatigueProbability, 0)} />
        <Stat label="疲劳开始" value={typeof sum?.fatigueStartSecond === 'number' ? clock(sum.fatigueStartSecond) : '—'} foot={typeof sum?.fatigueStartSecond === 'number' ? '会话内时间' : '未进入疲劳'} />
      </Stats>

      {/* 2 fatigue probability */}
      <Section title="疲劳概率" meta={`每个分析窗口一个点${ws[0]?.modelVersion ? ` · ${ws[0].modelVersion}` : ''}`}>
        <TrendChart
          points={ws.map((w) => ({ x: sec(w), y: (w.fatigueProbability ?? 0) * 100 }))}
          thresholds={[50]}
          yFormat={(v) => `${v}%`}
          xLabel={clock}
          height={210}
          empty="还没有分析窗口"
        />
        {ws.length > 1 && (
          <div className="ml-[34px] mr-4 mt-2">
            <div className="relative h-2 overflow-hidden rounded-full bg-[#ECE9E1]">
              {ws.map((w, i) => {
                const next = ws[i + 1]
                const from = sec(w) - sec(ws[0])
                const to = next ? sec(next) - sec(ws[0]) : total
                return (
                  <span
                    key={w.analysisId}
                    className={clsx('absolute inset-y-0', LABEL[w.label]?.tone ?? 'bg-ink/15')}
                    style={{ left: `${(from / total) * 100}%`, width: `${(Math.max(to - from, 0) / total) * 100}%` }}
                  />
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-ink/45">
              {(Object.keys(LABEL) as FatigueLabel[]).map((k) => (
                <span key={k} className="flex items-center gap-1.5">
                  <span className={clsx('h-2 w-3', LABEL[k].tone)} />
                  {LABEL[k].text}
                </span>
              ))}
            </div>
          </div>
        )}
      </Section>

      {/* 3 features */}
      <Section title="特征变化" meta="当前值 · 相对开始时的变化">
        <ul className="divide-y divide-rule border-y border-rule">
          {FEATURES.map((f) => {
            const vals = ws.map((w) => w.features?.[f.key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
            const first = vals[0]
            const last = vals[vals.length - 1]
            // a start value near zero (e.g. 5–10 Hz power before any tremor) makes a relative change meaningless
            const scale = Math.max(0, ...vals.map(Math.abs))
            const change =
              typeof first === 'number' && typeof last === 'number' && Math.abs(first) > scale * 0.05 ? ((last - first) / Math.abs(first)) * 100 : null
            return (
              <li key={f.key} className="grid grid-cols-[110px_1fr_88px_64px] items-center gap-5 py-3 text-[14px] md:grid-cols-[130px_1fr_96px_72px]">
                <span className="text-ink/70">{f.label}</span>
                <Sparkline values={vals} />
                <span className="text-right tabular-nums text-ink">{typeof last === 'number' ? f.fmt(last) : '—'}</span>
                <span className="text-right text-[12px] tabular-nums text-ink/50">
                  {change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(0)}%`}
                </span>
              </li>
            )
          })}
        </ul>
      </Section>


      {mdfs.length > 1 && (
        <Section title="频谱移位" meta="中值频率 MDF · 开始 vs 当前">
          <MdfShift first={mdfs[0]} last={mdfs[mdfs.length - 1]} />
        </Section>
      )}
      <Section title="时频图" meta="STFT · 原始肌电">
        <Spectrogram sessionId={id} poll={poll} />
      </Section>
      {/* 4 signal quality */}
      <Section
        title="信号质量"
        meta={[
          typeof qMeta.averageSqi === 'number' ? `平均 SQI ${Math.round(qMeta.averageSqi)}` : null,
          typeof qMeta.lowConfidenceWindows === 'number' ? `低置信窗口 ${qMeta.lowConfidenceWindows} 个` : null
        ]
          .filter(Boolean)
          .join(' · ') || undefined}
      >
        <TrendChart
          points={qPoints.map((p) => ({ x: p.elapsedSecond ?? 0, y: p.sqi }))}
          thresholds={[40, 70]}
          ticks={[0, 40, 70, 100]}
          xLabel={clock}
          height={170}
          empty="还没有信号质量数据"
        />
        <div className="mt-8">
          <ElectrodeHeatmap points={qPoints} />
        </div>
      </Section>

      {/* 5 windows */}
      <Section title="分析窗口" meta={`${ws.length} 个 · 最新在前`}>
        {ws.length === 0 ? (
          <p className="text-[13px] text-ink/45">还没有分析窗口。</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-rule text-[12px] text-ink/45">
                    <th className="py-2.5 pr-4 font-normal">时间</th>
                    <th className="py-2.5 pr-4 font-normal">判定</th>
                    <th className="py-2.5 pr-4 text-right font-normal">疲劳概率</th>
                    <th className="py-2.5 pr-4 text-right font-normal">置信度</th>
                    <th className="py-2.5 pr-4 text-right font-normal">信号质量</th>
                    <th className="py-2.5 font-normal">模型</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {recent.slice(0, shown).map((w) => (
                    <tr key={w.analysisId} className="transition-colors hover:bg-[#F5F3EE]">
                      <td className="py-2.5 pr-4 tabular-nums text-ink/55">{clock(sec(w))}</td>
                      <td className="py-2.5 pr-4">
                        <span className="inline-flex items-center gap-1.5 text-ink/80">
                          <span className={clsx('h-1.5 w-1.5 rounded-full', LABEL[w.label]?.tone ?? 'bg-ink/20')} />
                          {LABEL[w.label]?.text ?? w.label}
                          {w.lowConfidence && <span className="text-[11px] text-ink/35">低置信</span>}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-ink">{pct(w.fatigueProbability, 0)}</td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-ink/60">{pct(w.confidence, 0)}</td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-ink/60">{typeof w.sqi === 'number' ? Math.round(w.sqi) : '—'}</td>
                      <td className="py-2.5 text-ink/45">{w.modelVersion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {recent.length > PAGE && (
              <div className="mt-4 flex gap-5 text-[13px] text-ink/55">
                {shown < recent.length && (
                  <>
                    <button type="button" onClick={() => setShown((s) => s + PAGE)} className="transition-colors hover:text-ink">
                      加载更多 · 还有 {recent.length - shown} 个
                    </button>
                    <button type="button" onClick={() => setShown(recent.length)} className="transition-colors hover:text-ink">
                      全部展开
                    </button>
                  </>
                )}
                {shown > PAGE && (
                  <button type="button" onClick={() => setShown(PAGE)} className="transition-colors hover:text-ink">
                    收起
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </Section>
    </div>
  )
}
