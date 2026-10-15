'use client'
import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import { AlertTriangle, CheckCircle2, Plug, Radio, Waves, Zap } from 'lucide-react'
import { api, asList } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, KV, Loading, NeedSession, PageHeader, ProgressBar } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import Gauge from '@/components/charts/Gauge'
import { axis, base, C } from '@/components/charts/theme'
import ElectrodeGrid from '@/components/ElectrodeGrid'
import { isPatchLayout, orderChannels } from '@/lib/channels'
import { QUALITY_TEXT, fmt, isNum, qualityColor } from '@/lib/format'
import type { SignalQuality, SignalQualityPoint } from '@/lib/types'

export default function SignalQualityPage() {
  const { sessionId, session } = useCurrentSession()
  const live = useLive()
  const running = session?.status === 'RUNNING'
  const latest = useApi(() => (sessionId ? api.sessions.signalQualityLatest(sessionId) : null), [sessionId], { interval: running ? 4000 : 0 })
  const timeline = useApi(() => (sessionId ? api.sessions.signalQualityTimeline(sessionId) : null), [sessionId], { interval: running ? 10000 : 0, keepPrevious: true })

  const q: SignalQuality | null = useMemo(() => {
    const base = latest.data || null
    const l = live.signalQuality
    if (!base && !l) return null
    return { ...(base || { sqi: 0 }), ...(l || {}) } as SignalQuality
  }, [latest.data, live.signalQuality])

  const points = useMemo(() => {
    const hist = asList<SignalQualityPoint>(timeline.data)
    const useElapsed = hist.length > 0 && hist.every((p) => isNum(p.elapsedSecond))
    const arr: [number, number][] = hist.map((p, i) => [useElapsed ? p.elapsedSecond! : p.timestamp ?? i, p.sqi])
    if (!useElapsed) {
      for (const s of live.sqiHistory) arr.push([s.t, s.sqi])
    }
    arr.sort((a, b) => a[0] - b[0])
    return { arr, useElapsed }
  }, [timeline.data, live.sqiHistory])

  const option = useMemo<EChartsOption>(
    () =>
      base({
        grid: { left: 44, right: 16, top: 30, bottom: 30 },
        xAxis: axis(points.useElapsed ? 'elapsed (s)' : undefined, { type: points.useElapsed ? 'value' : 'time', splitLine: { show: false } }) as EChartsOption['xAxis'],
        yAxis: axis('SQI', { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
        visualMap: {
          show: false,
          dimension: 1,
          pieces: [
            { lt: 40, color: C.danger },
            { gte: 40, lt: 80, color: C.warn },
            { gte: 80, color: C.lime }
          ]
        },
        series: [
          {
            type: 'line',
            name: 'SQI',
            data: points.arr,
            showSymbol: false,
            lineStyle: { width: 2 },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: C.danger, type: 'dashed' },
              label: { color: C.danger, formatter: 'SQI 40 · 低于此值不计入风险' },
              data: [{ yAxis: 40 }]
            },
            areaStyle: { opacity: 0.08 }
          }
        ]
      }),
    [points]
  )

  if (!sessionId) return <NeedSession />

  const sqi = q?.sqi
  const per = q?.perChannel
  const channelList = orderChannels([...((session?.channels as string[] | undefined) || []), ...Object.keys(per || {})])
  const patch = isPatchLayout(channelList)
  const total = q?.totalChannels ?? channelList.length
  const good = q?.goodChannels ?? (per ? Object.values(per).filter((c) => (c?.sqi ?? 0) >= 70).length : undefined)
  const issues: { label: string; bad: boolean; text: string; icon: typeof Plug }[] = q
    ? [
        { label: '电极接触 Contact', bad: !!q.contact && q.contact !== 'GOOD', text: q.contact ? QUALITY_TEXT[q.contact] || q.contact : '—', icon: Plug },
        { label: '50 Hz 工频干扰', bad: (q.powerlineNoise ?? 0) > 0.3, text: isNum(q.powerlineNoise) ? fmt(q.powerlineNoise, 2) : '—', icon: Zap },
        { label: '基线漂移 Baseline drift', bad: (q.baselineDrift ?? 0) > 0.3, text: isNum(q.baselineDrift) ? fmt(q.baselineDrift, 2) : '—', icon: Waves },
        { label: '信号饱和 Saturation', bad: !!q.saturation, text: q.saturation === undefined ? '—' : q.saturation ? '检测到' : '无', icon: AlertTriangle },
        { label: '运动伪迹 Motion artifact', bad: !!q.motionArtifact, text: q.motionArtifact === undefined ? '—' : q.motionArtifact ? '检测到' : '无', icon: Radio }
      ]
    : []

  return (
    <div>
      <PageHeader
        code="02 · SIGNAL QUALITY GUARDIAN"
        title="信号质量中心"
        subtitle="逐电极检测接触、工频干扰、基线漂移、饱和与运动伪迹（FES 贴片共 12 个电极）。SQI < 40 的窗口标记为低可信，不进入风险计算。"
      />
      {latest.error && !q && <ErrorBox error={latest.error} onRetry={latest.reload} />}
      {latest.loading && !q && <Loading />}
      {!latest.loading && !latest.error && !q && <Empty text="暂无信号质量数据" hint="Session 开始采集后，每个窗口都会输出 SQI。" />}

      {q && (
        <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
          <Card title="SQI · Signal Quality Index" icon={<CheckCircle2 className="h-4 w-4" />}>
            <Gauge
              value={sqi}
              max={100}
              label={q.level ? QUALITY_TEXT[q.level] || q.level : 'SQI'}
              color={qualityColor(q.level, sqi)}
              stops={[
                [0.4, C.danger],
                [0.8, C.warn],
                [1, C.lime]
              ]}
              height={210}
            />
            {patch ? (
              <div className="mt-2 rounded-xl border border-line px-3 py-2 text-center text-xs text-dim">
                良好电极{' '}
                <span className="num text-base" style={{ color: (good ?? 0) >= total - 3 ? C.lime : C.warn }}>
                  {isNum(good) ? good : '—'}
                </span>
                <span className="num"> / {total}</span>
                <div className="mt-0.5 text-[11px]">整窗 SQI 取各电极的第 25 百分位：最多 3 个电极质量差，窗口仍然有效</div>
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-3">
                {(['LEFT', 'RIGHT'] as const).map((ch) => {
                  const c = per?.[ch]
                  return (
                    <div key={ch} className="rounded-xl border border-line p-3">
                      <div className="text-[11px] tracking-widest text-dim">{ch}</div>
                      <div className="num mt-1 text-xl font-light" style={{ color: qualityColor(c?.contact, c?.sqi) }}>
                        {isNum(c?.sqi) ? Math.round(c!.sqi) : '—'}
                      </div>
                      <div className="text-[11px] text-dim">接触 {c?.contact ? QUALITY_TEXT[c.contact] || c.contact : '—'}</div>
                      <ProgressBar value={c?.sqi} color={qualityColor(c?.contact, c?.sqi)} className="mt-2 !h-1" />
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {issues.map((it) => (
                <div key={it.label} className="card px-4 py-3" style={it.bad ? { borderColor: '#ff5c6c66' } : undefined}>
                  <it.icon className="h-4 w-4" style={{ color: it.bad ? C.danger : C.lime }} />
                  <div className="mt-2 text-[11px] text-dim">{it.label}</div>
                  <div className="num mt-0.5 text-lg" style={{ color: it.bad ? C.danger : '#fff' }}>
                    {it.text}
                  </div>
                </div>
              ))}
            </div>
            {patch && (
              <Card title="电极质量 · FES 12 电极贴片" icon={<Plug className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">默认 CH1–CH6 左侧 · CH7–CH12 右侧</span>}>
                <ElectrodeGrid channels={channelList} quality={per} features={live.channelFeatures} />
              </Card>
            )}
            <Card title="提示信息 Messages" icon={<AlertTriangle className="h-4 w-4" />}>
              {q.messages && q.messages.length > 0 ? (
                <ul className="space-y-2">
                  {q.messages.map((m, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/[0.06] px-3 py-2 text-sm text-[#ffe0a3]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {m}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex items-center gap-2 text-sm text-lime">
                  <CheckCircle2 className="h-4 w-4" /> 信号质量正常，无异常提示
                </div>
              )}
              <div className="mt-4 grid gap-x-8 md:grid-cols-2">
                <KV k="当前等级 level" v={<Badge color={qualityColor(q.level, sqi)}>{q.level || '—'}</Badge>} />
                <KV k="风险计算门控" v={isNum(sqi) && sqi < 40 ? <span className="text-danger">低可信 · 已排除</span> : <span className="text-lime">纳入计算</span>} />
              </div>
            </Card>
          </div>
        </div>
      )}

      <Card title="SQI 时间线" icon={<Waves className="h-4 w-4" />} className="mt-5" actions={<span className="text-[11px] text-dim">GET /signal-quality/timeline + WS SIGNAL_QUALITY</span>}>
        {timeline.error && <ErrorBox error={timeline.error} compact onRetry={timeline.reload} />}
        {points.arr.length ? <EChart option={option} height={260} /> : !timeline.loading && <Empty text="暂无 SQI 历史" />}
      </Card>
      <Disclaimer className="mt-4" />
    </div>
  )
}
