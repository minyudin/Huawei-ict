'use client'
import { useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { AlertOctagon, BarChart3, LineChart, ShieldAlert } from 'lucide-react'
import { api, asList } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, KV, Loading, Modal, NeedSession, PageHeader, ProgressBar, RiskBadge } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { RISK_FACTOR_TEXT, dateTime, duration, fmt, isNum, normalizeFactor, riskColor } from '@/lib/format'
import type { RiskEvent, RiskFactor, RiskTimelinePoint } from '@/lib/types'

function factorValueText(f: RiskFactor) {
  if (f.name === 'SITTING_DURATION') return `${fmt(f.value, 0)} min`
  if (f.name === 'FATIGUE_PROBABILITY' || f.name === 'MULTI_PEAK_RATIO' || f.name === 'BASELINE_DEVIATION') return `${(f.value * 100).toFixed(1)}%`
  return fmt(f.value, 2)
}

export default function RiskPage() {
  const { sessionId, session } = useCurrentSession()
  const live = useLive()
  const running = session?.status === 'RUNNING'
  const latest = useApi(() => (sessionId ? api.sessions.riskLatest(sessionId) : null), [sessionId], { interval: running ? 3000 : 0 })
  const timeline = useApi(() => (sessionId ? api.sessions.riskTimeline(sessionId) : null), [sessionId], { interval: running ? 10000 : 0, keepPrevious: true })
  const events = useApi(() => (sessionId ? api.sessions.riskEvents(sessionId) : null), [sessionId], { interval: running ? 10000 : 0, keepPrevious: true })
  const [detailId, setDetailId] = useState<string | null>(null)
  const detail = useApi(() => (detailId ? api.riskEvents.get(detailId) : null), [detailId])

  const r = latest.data
  const score = live.risk?.riskScore ?? r?.riskScore
  const level = live.risk?.riskLevel ?? r?.riskLevel

  const factors = useMemo(
    () =>
      (r?.factors || []).map((f) => {
        const norm = isNum(f.normalized) ? f.normalized : normalizeFactor(f.name, f.value)
        const contribution = isNum(f.contribution) ? f.contribution : 100 * f.weight * norm
        return { ...f, norm, contribution }
      }),
    [r]
  )

  const pts = useMemo(() => asList<RiskTimelinePoint>(timeline.data), [timeline.data])
  const useElapsed = pts.length > 0 && pts.every((p) => isNum(p.elapsedSecond))
  const tlOption = useMemo<EChartsOption>(
    () =>
      base({
        grid: { left: 40, right: 16, top: 20, bottom: 30 },
        xAxis: axis(undefined, {
          type: useElapsed ? 'value' : 'time',
          splitLine: { show: false },
          ...(useElapsed ? { axisLabel: { color: C.dim, formatter: (v: number) => `${Math.round(v / 60)}m` } } : {})
        }) as EChartsOption['xAxis'],
        yAxis: axis(undefined, { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
        visualMap: { show: false, dimension: 1, pieces: [{ lte: 30, color: C.lime }, { gt: 30, lte: 60, color: C.warn }, { gt: 60, color: C.danger }] },
        series: [
          {
            type: 'line',
            name: 'Risk Score',
            data: pts.map((p) => [useElapsed ? p.elapsedSecond! : p.timestamp, p.riskScore]),
            showSymbol: false,
            lineStyle: { width: 2 },
            areaStyle: { opacity: 0.08 },
            markArea: {
              silent: true,
              data: [
                [{ yAxis: 0, itemStyle: { color: C.lime + '08' } }, { yAxis: 30 }],
                [{ yAxis: 30, itemStyle: { color: C.warn + '08' } }, { yAxis: 60 }],
                [{ yAxis: 60, itemStyle: { color: C.danger + '0c' } }, { yAxis: 100 }]
              ] as never
            }
          }
        ]
      }),
    [pts, useElapsed]
  )

  const evs = useMemo(() => asList<RiskEvent>(events.data), [events.data])

  if (!sessionId) return <NeedSession />

  return (
    <div>
      <PageHeader
        code="06 · RISK CENTER"
        title="风险预警中心"
        subtitle="riskScore = 100 × (0.50·P_fatigue + 0.20·MPR_norm + 0.15·Sitting_norm + 0.15·BaselineDev_norm) · 0–30 LOW / 31–60 MEDIUM / 61–100 HIGH · 连续 3 个 HIGH 窗口生成风险事件"
      />
      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <Card title="最新风险" icon={<ShieldAlert className="h-4 w-4" />}>
          {latest.loading && !r && <Loading />}
          {latest.error && !r && <ErrorBox error={latest.error} compact onRetry={latest.reload} />}
          {!latest.loading && !latest.error && !r && !live.risk && <Empty text="暂无风险评分" />}
          {(r || live.risk) && (
            <>
              <div className="num text-6xl font-extralight" style={{ color: riskColor(level, score) }}>
                {isNum(score) ? Math.round(score) : '—'}
              </div>
              <div className="mt-2">
                <RiskBadge level={level} />
              </div>
              <ProgressBar value={score} color={riskColor(level, score)} className="mt-4" />
              <div className="mt-2 text-xs text-dim">{r ? dateTime(r.timestamp) : ''}</div>
            </>
          )}
        </Card>
        <Card title="风险因子拆解 Factors" icon={<BarChart3 className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">贡献 = 100 × weight × normalized</span>}>
          {factors.length === 0 && <Empty text="暂无因子数据" className="!py-6" />}
          <div className="space-y-4">
            {factors.map((f) => (
              <div key={f.name}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="text-white">{RISK_FACTOR_TEXT[f.name] || f.name}</span>
                  <span className="num text-xs text-dim">
                    值 {factorValueText(f)} · 归一化 {(f.norm * 100).toFixed(0)}% · 权重 {f.weight} ·{' '}
                    <span className="text-white">贡献 {f.contribution.toFixed(1)} 分</span>
                  </span>
                </div>
                <div className="relative h-2.5 overflow-hidden rounded-full bg-white/[0.05]">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-white/10" style={{ width: `${f.weight * 100}%` }} />
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${f.contribution}%`, background: C.warn, boxShadow: `0 0 10px ${C.warn}66` }} />
                </div>
              </div>
            ))}
          </div>
          {factors.length > 0 && (
            <div className="mt-4 text-[11px] text-dim">浅色条 = 该因子满额权重；橙色条 = 当前实际贡献。无个人基线时 BaselineDev 权重并入 P_fatigue。</div>
          )}
        </Card>
      </div>

      <Card title="风险时间线" icon={<LineChart className="h-4 w-4" />} className="mt-5">
        {timeline.error && <ErrorBox error={timeline.error} compact onRetry={timeline.reload} />}
        {timeline.loading && !timeline.data && <Loading />}
        {pts.length ? <EChart option={tlOption} height={260} /> : timeline.data && <Empty text="暂无风险时间线" />}
      </Card>

      <Card title="风险事件" icon={<AlertOctagon className="h-4 w-4" />} className="mt-5" actions={<span className="num text-[11px] text-dim">{evs.length} 条</span>}>
        {events.error && <ErrorBox error={events.error} compact onRetry={events.reload} />}
        {events.data && evs.length === 0 && <Empty text="暂无风险事件" hint="连续 3 个窗口为 HIGH 时生成。" />}
        {evs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-x">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>等级</th>
                  <th>事件</th>
                  <th>说明</th>
                  <th>状态</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {evs.map((e) => (
                  <tr key={e.riskEventId}>
                    <td className="num">{dateTime(e.startTime || e.createdAt || e.timestamp)}</td>
                    <td><RiskBadge level={e.level || e.riskLevel} score={e.riskScore} /></td>
                    <td className="text-white">{e.title || e.code || '风险事件'}</td>
                    <td className="max-w-[360px] truncate">{e.message || '—'}</td>
                    <td>{e.status ? <Badge>{e.status}</Badge> : '—'}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => setDetailId(e.riskEventId)}>详情</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!detailId} onClose={() => setDetailId(null)} title={`风险事件 #${detailId}`}>
        {detail.loading && <Loading />}
        {detail.error && <ErrorBox error={detail.error} compact />}
        {detail.data && (
          <div>
            <KV k="等级" v={<RiskBadge level={detail.data.level || detail.data.riskLevel} score={detail.data.riskScore} />} />
            <KV k="代码" v={detail.data.code || '—'} />
            <KV k="标题" v={detail.data.title || '—'} />
            <KV k="说明" v={detail.data.message || '—'} />
            <KV k="开始" v={dateTime(detail.data.startTime || detail.data.createdAt || detail.data.timestamp)} />
            <KV k="结束" v={dateTime(detail.data.endTime)} />
            {isNum(detail.data.elapsedSecond) && <KV k="虚拟时间" v={duration(detail.data.elapsedSecond)} />}
            <KV k="关联干预" v={detail.data.interventionId ? `#${detail.data.interventionId}` : '—'} />
            {detail.data.factors?.map((f) => <KV key={f.name} k={RISK_FACTOR_TEXT[f.name] || f.name} v={`${factorValueText(f)} × ${f.weight}`} />)}
          </div>
        )}
      </Modal>
      <Disclaimer className="mt-4" />
    </div>
  )
}
