'use client'
import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import { Activity, Flag, Layers, Timer } from 'lucide-react'
import { api } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession } from '@/context/SessionContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, Loading, NeedSession, PageHeader } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { fetchAllAnalysis, PAPER_STAGES, stageSegments } from '@/lib/data'
import { STAGE_META, duration, isNum, timeOnly } from '@/lib/format'
import type { FatigueStage } from '@/lib/types'

export default function TimelinePage() {
  const { sessionId, session } = useCurrentSession()
  const running = session?.status === 'RUNNING'
  const tl = useApi(() => (sessionId ? api.sessions.fatigueTimeline(sessionId) : null), [sessionId], { interval: running ? 10000 : 0, keepPrevious: true })
  const windows = useApi(() => (sessionId ? fetchAllAnalysis(sessionId) : null), [sessionId], { interval: running ? 20000 : 0, keepPrevious: true })

  const points = useMemo(() => [...(tl.data?.points || [])].sort((a, b) => a.elapsedSecond - b.elapsedSecond), [tl.data])
  const segs = useMemo(() => stageSegments(points), [points])
  const maxX = useMemo(() => {
    const a = points.length ? points[points.length - 1].elapsedSecond : 0
    const w = windows.data?.length ? windows.data[windows.data.length - 1].windowEndMs / 1000 : 0
    return Math.max(a, w, 60)
  }, [points, windows.data])

  const stageArea = useMemo(
    () =>
      segs.map((s) => [
        { xAxis: s.start, itemStyle: { color: STAGE_META[s.stage]?.color + '1f' } },
        { xAxis: s.end }
      ]),
    [segs]
  )

  const bandOption = useMemo<EChartsOption>(() => {
    const stages = Object.keys(STAGE_META) as FatigueStage[]
    return base({
      grid: { left: 150, right: 20, top: 10, bottom: 30 },
      tooltip: { show: true, trigger: 'item', backgroundColor: 'rgba(11,18,20,0.95)', borderColor: 'rgba(255,255,255,0.1)', textStyle: { color: '#e6eef0' } },
      xAxis: axis('elapsed', { type: 'value', min: 0, max: maxX, axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, {
        type: 'category',
        data: ['论文三阶段', 'MyoGuard 阶段'],
        splitLine: { show: false },
        axisLabel: { color: C.text }
      }) as EChartsOption['yAxis'],
      series: [
        {
          type: 'custom',
          renderItem: ((params: unknown, apiR: { value: (i: number) => number; coord: (v: number[]) => number[]; size: (v: number[]) => number[]; style: () => unknown }) => {
            const y = apiR.value(0)
            const s = apiR.coord([apiR.value(1), y])
            const e = apiR.coord([apiR.value(2), y])
            const h = (apiR.size([0, 1]) as number[])[1] * 0.56
            return { type: 'rect', shape: { x: s[0], y: s[1] - h / 2, width: Math.max(1, e[0] - s[0]), height: h, r: 4 }, style: apiR.style() }
          }) as never,
          encode: { x: [1, 2], y: 0 },
          data: [
            ...PAPER_STAGES.map((p) => ({
              name: p.name,
              value: [0, p.start, Math.min(p.end, Math.max(maxX, 3400))],
              itemStyle: { color: p.color + '55' }
            })),
            ...segs.map((s) => ({
              name: `${STAGE_META[s.stage]?.text ?? s.stage} · ${duration(s.start)}–${duration(s.end)}`,
              value: [1, s.start, s.end],
              itemStyle: { color: STAGE_META[s.stage]?.color ?? C.dim }
            }))
          ]
        }
      ],
      legend: { show: false },
      color: stages.map((k) => STAGE_META[k].color)
    })
  }, [segs, maxX])

  const curveOption = useMemo<EChartsOption>(
    () =>
      base({
        grid: { left: 44, right: 44, top: 30, bottom: 30 },
        legend: { data: ['疲劳概率 %', 'Risk Score'] },
        xAxis: axis('elapsed', { type: 'value', min: 0, max: maxX, splitLine: { show: false }, axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` } }) as EChartsOption['xAxis'],
        yAxis: axis(undefined, { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
        series: [
          {
            name: '疲劳概率 %',
            type: 'line',
            showSymbol: false,
            smooth: true,
            data: points.map((p) => [p.elapsedSecond, +(p.fatigueProbability * 100).toFixed(1)]),
            lineStyle: { width: 2, color: C.teal },
            areaStyle: { color: C.teal + '14' },
            markArea: { silent: true, data: stageArea as never }
          },
          {
            name: 'Risk Score',
            type: 'line',
            showSymbol: false,
            smooth: true,
            data: points.map((p) => [p.elapsedSecond, p.riskScore]),
            lineStyle: { width: 2, color: C.warn },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'dashed', color: 'rgba(255,255,255,0.25)' },
              label: { color: C.dim, formatter: '{b}' },
              data: [
                { name: '1600 s', xAxis: 1600 },
                { name: '3100 s', xAxis: 3100 }
              ]
            }
          }
        ]
      }),
    [points, stageArea, maxX]
  )

  const metricOption = (key: 'multiPeakRatio' | 'rms' | 'mdf', name: string, color: string) => {
    const data = (windows.data || []).filter((w) => isNum(w.features?.[key])).map((w) => [w.windowStartMs / 1000, w.features[key] as number])
    return base({
      grid: { left: 52, right: 16, top: 26, bottom: 26 },
      legend: { show: false },
      title: { text: name, left: 0, top: 0, textStyle: { color: C.text, fontSize: 12, fontWeight: 400 } },
      xAxis: axis(undefined, { type: 'value', min: 0, max: maxX, splitLine: { show: false }, axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', scale: true }) as EChartsOption['yAxis'],
      series: [{ type: 'line', name, data, showSymbol: false, sampling: 'lttb', lineStyle: { width: 1.5, color }, markArea: { silent: true, data: stageArea as never } }]
    }) as EChartsOption
  }

  const milestones = useMemo(() => {
    const seen = new Set<string>()
    return points.filter((p) => (seen.has(p.stage) ? false : (seen.add(p.stage), true)))
  }, [points])

  if (!sessionId) return <NeedSession />

  return (
    <div>
      <PageHeader
        code="05 · FATIGUE EVOLUTION"
        title="疲劳演化中心"
        subtitle="保存完整过程而非单窗口标签：MyoGuard 阶段与 InfoMat 论文久坐三阶段（0–1600 s / 1600–3100 s / >3100 s）直接对应。"
      />
      {tl.error && !tl.data && <ErrorBox error={tl.error} onRetry={tl.reload} />}
      {tl.loading && !tl.data && <Loading />}
      {tl.data && points.length === 0 && <Empty text="暂无疲劳时间线" hint="Session 运行并产生 AI 分析窗口后生成。" />}

      {points.length > 0 && (
        <>
          <Card title="阶段带 Stage band" icon={<Layers className="h-4 w-4" />}>
            <EChart option={bandOption} height={150} notMerge />
            <div className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(STAGE_META) as FatigueStage[]).map((k) => (
                <Badge key={k} color={STAGE_META[k].color}>
                  {STAGE_META[k].text} · <span className="opacity-70">{STAGE_META[k].paper}</span>
                </Badge>
              ))}
            </div>
          </Card>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_320px]">
            <Card title="疲劳概率 / 风险曲线" icon={<Activity className="h-4 w-4" />}>
              <EChart option={curveOption} height={300} />
            </Card>
            <Card title="阶段里程碑" icon={<Flag className="h-4 w-4" />}>
              <ol className="relative ml-2 space-y-4 border-l border-line pl-5">
                {milestones.map((m) => (
                  <li key={m.stage} className="relative">
                    <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full" style={{ background: STAGE_META[m.stage]?.color, boxShadow: `0 0 10px ${STAGE_META[m.stage]?.color}` }} />
                    <div className="text-sm text-white">{STAGE_META[m.stage]?.text ?? m.stage}</div>
                    <div className="num text-xs text-dim">
                      {duration(m.elapsedSecond)} · {timeOnly(m.timestamp)} · P={(m.fatigueProbability * 100).toFixed(0)}% · Risk {Math.round(m.riskScore)}
                    </div>
                    <div className="text-[11px] text-dim/80">论文对应：{STAGE_META[m.stage]?.paper}</div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </>
      )}

      <Card title="特征演化曲线 MPR / RMS / MDF" icon={<Timer className="h-4 w-4" />} className="mt-5" actions={<span className="text-[11px] text-dim">来自分析窗口列表</span>}>
        {windows.error && <ErrorBox error={windows.error} compact onRetry={windows.reload} />}
        {windows.loading && !windows.data && <Loading />}
        {windows.data && windows.data.length === 0 && <Empty text="暂无分析窗口" />}
        {windows.data && windows.data.length > 0 && (
          <div className="grid gap-3 lg:grid-cols-3">
            <EChart option={metricOption('multiPeakRatio', 'Multi-Peak Ratio ↑', C.warn)} height={200} />
            <EChart option={metricOption('rms', 'RMS (mV)', C.lime)} height={200} />
            <EChart option={metricOption('mdf', 'MDF (Hz) ↓', C.sky)} height={200} />
          </div>
        )}
      </Card>
      <Disclaimer className="mt-4" />
    </div>
  )
}
