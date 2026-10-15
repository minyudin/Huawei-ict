'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import type { EChartsOption } from 'echarts'
import { ArrowLeft, Bot, FileText, Lightbulb, Printer, Sparkles } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession } from '@/context/SessionContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, KV, Loading, PageHeader, Spinner, Stat, StatusBadge } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { stageSegments } from '@/lib/data'
import { DISCLAIMER, STAGE_META, dateTime, duration, fmt, isNum, minutes, pct, riskColor } from '@/lib/format'
import type { Intervention } from '@/lib/types'

export default function ReportPage() {
  const params = useParams<{ sessionId: string }>()
  const id = decodeURIComponent(params.sessionId)
  const { setSessionId } = useCurrentSession()
  const detail = useApi(() => api.sessions.get(id), [id])
  const report = useApi(() => api.sessions.report(id), [id])
  const summary = useApi(() => api.sessions.analysisSummary(id).catch(() => null), [id])
  const timeline = useApi(() => api.sessions.fatigueTimeline(id).catch(() => null), [id])
  const interventions = useApi(() => api.sessions.interventions(id).catch(() => null), [id])
  const [ai, setAi] = useState<{ text: string; generatedBy: string; disclaimer?: string } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState<string | null>(null)

  const points = useMemo(() => [...(timeline.data?.points || [])].sort((a, b) => a.elapsedSecond - b.elapsedSecond), [timeline.data])
  const option = useMemo<EChartsOption>(() => {
    const segs = stageSegments(points)
    return base({
      grid: { left: 40, right: 16, top: 30, bottom: 30 },
      legend: { data: ['疲劳概率 %', 'Risk Score'] },
      xAxis: axis(undefined, { type: 'value', min: 0, splitLine: { show: false }, axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
      series: [
        {
          name: '疲劳概率 %',
          type: 'line',
          showSymbol: false,
          data: points.map((p) => [p.elapsedSecond, +(p.fatigueProbability * 100).toFixed(1)]),
          lineStyle: { color: C.teal, width: 2 },
          itemStyle: { color: C.teal },
          markArea: { silent: true, data: segs.map((s) => [{ xAxis: s.start, itemStyle: { color: (STAGE_META[s.stage]?.color ?? '#888') + '1c' } }, { xAxis: s.end }]) as never }
        },
        { name: 'Risk Score', type: 'line', showSymbol: false, data: points.map((p) => [p.elapsedSecond, p.riskScore]), lineStyle: { color: C.warn, width: 2 }, itemStyle: { color: C.warn } }
      ]
    })
  }, [points])

  const genAi = async () => {
    setAiBusy(true)
    setAiErr(null)
    try {
      setAi(await api.sessions.aiReport(id))
    } catch (e) {
      setAiErr(errMsg(e))
    } finally {
      setAiBusy(false)
    }
  }

  const r = report.data
  const s = summary.data
  const d = detail.data
  const ivs = asList<Intervention>(interventions.data)
  const ivSummary = r?.interventionSummary || []

  return (
    <div>
      <div className="mb-3 print:hidden">
        <Link href="/history" className="inline-flex items-center gap-1 text-xs text-dim hover:text-white">
          <ArrowLeft className="h-3 w-3" /> 返回历史报告
        </Link>
      </div>
      <PageHeader
        code="SESSION REPORT"
        title={`监测报告 · Session #${id}`}
        subtitle={d ? `${d.protocol} · ${dateTime(d.startTime)} → ${dateTime(d.endTime)} · ${d.samplingRate} Hz · ${d.channels?.join(' / ')}` : undefined}
        actions={
          <div className="flex gap-2 print:hidden">
            <button className="btn" onClick={() => setSessionId(id)}>设为当前 Session</button>
            <button className="btn btn-teal" onClick={genAi} disabled={aiBusy}>
              {aiBusy ? <Spinner /> : <Bot className="h-4 w-4" />}AI 自然语言报告
            </button>
            <button className="btn btn-primary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />打印 / 导出 PDF
            </button>
          </div>
        }
      />

      {report.error && <ErrorBox error={report.error} onRetry={report.reload} />}
      {report.loading && !r && <Loading />}

      {r && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="监测时长" value={duration(r.durationSeconds)} hint={minutes(r.durationSeconds)} />
            <Stat label="平均风险" value={fmt(r.averageRisk, 0)} color={riskColor(null, r.averageRisk)} />
            <Stat label="最高风险" value={fmt(r.maxRisk, 0)} color={riskColor(null, r.maxRisk)} />
            <Stat label="平均疲劳概率" value={pct(r.averageFatigueProbability)} />
            <Stat label="高风险时长" value={duration(r.highRiskDurationSeconds)} />
            <Stat label="疲劳起始" value={isNum(r.fatigueStartSecond) ? duration(r.fatigueStartSecond) : '未出现'} hint={isNum(r.fatigueStartSecond) ? `第 ${(r.fatigueStartSecond / 60).toFixed(0)} 分钟` : undefined} />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_380px]">
            <Card title="疲劳演化 · 概率与风险" icon={<FileText className="h-4 w-4" />}>
              {points.length ? <EChart option={option} height={280} /> : <Empty text="无疲劳时间线数据" />}
            </Card>
            <Card title="关键发现 Key findings" icon={<Lightbulb className="h-4 w-4" />}>
              {r.keyFindings?.length ? (
                <ul className="space-y-2">
                  {r.keyFindings.map((k) => (
                    <li key={k} className="flex items-start gap-2 text-sm text-soft">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />
                      {k}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty text="无关键发现" className="!py-4" />
              )}
              {s && (
                <div className="mt-4 border-t border-line pt-3">
                  <div className="mb-1 text-[11px] uppercase tracking-widest text-dim">Analysis summary</div>
                  <KV k="最大疲劳概率" v={pct(s.maxFatigueProbability)} />
                  <KV k="平均 RMS" v={`${fmt(s.averageRms, 3)} mV`} />
                  <KV k="平均 MDF" v={`${fmt(s.averageMdf, 1)} Hz`} />
                  <KV k="平均 MPR" v={pct(s.averageMultiPeakRatio)} />
                </div>
              )}
              {d && (
                <div className="mt-3">
                  <KV k="状态" v={<StatusBadge status={d.status} />} />
                </div>
              )}
            </Card>
          </div>

          <Card title="干预记录" icon={<Sparkles className="h-4 w-4" />} className="mt-5">
            {ivs.length === 0 && ivSummary.length === 0 && <Empty text="本次监测无干预" className="!py-4" />}
            {ivs.map((i) => (
              <KV
                key={i.interventionId}
                k={<span className="text-white">{i.title}</span>}
                v={<span className="flex items-center gap-2 text-xs">{dateTime(i.startedAt || i.startTime || i.createdAt)} <Badge>{i.status}</Badge></span>}
              />
            ))}
            {ivs.length === 0 &&
              ivSummary.map((x, idx) => (
                <div key={idx} className="text-sm text-soft">{typeof x === 'string' ? x : JSON.stringify(x)}</div>
              ))}
          </Card>
        </>
      )}

      {(ai || aiErr || aiBusy) && (
        <Card title="AI 自然语言报告" icon={<Bot className="h-4 w-4" />} className="mt-5" actions={ai && <Badge color={C.teal}>{ai.generatedBy}</Badge>}>
          {aiBusy && <Loading text="大模型生成中…" />}
          {aiErr && <ErrorBox error={new Error(aiErr)} compact onRetry={genAi} />}
          {ai && (
            <>
              <div className="whitespace-pre-wrap text-[15px] leading-8 text-white">{ai.text}</div>
              <Disclaimer className="mt-4" text={ai.disclaimer || DISCLAIMER} />
            </>
          )}
        </Card>
      )}
      <Disclaimer className="mt-6" />
    </div>
  )
}
