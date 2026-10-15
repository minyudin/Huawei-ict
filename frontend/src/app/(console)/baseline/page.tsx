'use client'
import { useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { BarChart3, Gauge as GaugeIcon, Hammer, ListChecks } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, Loading, PageHeader, Spinner, Stat } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C, tooltip } from '@/components/charts/theme'
import { dateTime, duration, fmt, isNum, pct, signedPct } from '@/lib/format'
import type { BaselineComparison } from '@/lib/types'

const ROWS: { key: string; name: string; cmp: keyof BaselineComparison & string; fmt: (v: unknown) => string; unit?: string }[] = [
  { key: 'rms', name: 'RMS', cmp: 'rmsChangePercent', fmt: (v) => fmt(v, 3), unit: 'mV' },
  { key: 'mdf', name: 'MDF 中值频率', cmp: 'mdfChangePercent', fmt: (v) => fmt(v, 1), unit: 'Hz' },
  { key: 'multiPeakRatio', name: 'Multi-Peak Ratio', cmp: 'multiPeakChangePercent', fmt: (v) => pct(v) },
  { key: 'symmetryIndex', name: 'Symmetry 对称性', cmp: 'symmetryChangePercent', fmt: (v) => pct(v, 0) }
]

export default function BaselinePage() {
  const { user } = useAuth()
  const { sessionId, session } = useCurrentSession()
  const { success, error: toastErr } = useToast()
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

  const current: Record<string, number | undefined> = useMemo(
    () => ({ ...(latest.data?.features || {}), ...(realtime.data?.features || {}) }),
    [latest.data, realtime.data]
  )
  const bm = (baseline.data?.metrics || {}) as Record<string, number | undefined>

  const barOption = useMemo<EChartsOption>(() => {
    const c = comp.data || {}
    const data = ROWS.map((r) => (isNum(c[r.cmp]) ? (c[r.cmp] as number) : 0))
    return base({
      grid: { left: 130, right: 40, top: 10, bottom: 28 },
      tooltip: { ...tooltip, valueFormatter: (v: unknown) => signedPct(v as number) },
      xAxis: axis('%', { type: 'value' }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'category', data: ROWS.map((r) => r.name), splitLine: { show: false }, axisLabel: { color: C.text } }) as EChartsOption['yAxis'],
      series: [
        {
          type: 'bar',
          data: data.map((v) => ({ value: +v.toFixed(1), itemStyle: { color: v >= 0 ? C.warn : C.sky, borderRadius: 4 } })),
          barWidth: 14,
          label: { show: true, position: 'right', color: C.text, formatter: (p: { value: unknown }) => signedPct(p.value as number) }
        }
      ]
    })
  }, [comp.data])

  const build = async () => {
    if (!uid || picked.length === 0) return
    setBuilding(true)
    try {
      await api.users.buildBaseline(uid, { sessionIds: picked, strategy: 'AVERAGE_NORMAL_WINDOWS' })
      success('个人基线已重新建立')
      setPicked([])
      await baseline.reload()
      void comp.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBuilding(false)
    }
  }

  const b = baseline.data
  return (
    <div>
      <PageHeader
        code="04 · PERSONAL BASELINE"
        title="个人基线中心"
        subtitle="以个人正常状态（非疲劳窗口平均）为参照，衡量当前肌电相对个人基线的偏离——风险评分中的 BaselineDev_norm 即来源于此。"
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card
          title="当前基线 Normal Baseline"
          icon={<GaugeIcon className="h-4 w-4" />}
          actions={b && <Badge color={C.lime}>v{b.version}</Badge>}
        >
          {baseline.loading && !b && <Loading />}
          {baseline.error && !b && <ErrorBox error={baseline.error} compact onRetry={baseline.reload} />}
          {!baseline.loading && !b && !baseline.error && <Empty text="尚未建立个人基线" hint="请在右侧勾选若干已结束的、状态正常的 Session 建立基线。" />}
          {b && (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                <Stat label="RMS" value={fmt(b.metrics.rms, 3)} unit="mV" />
                <Stat label="MDF" value={fmt(b.metrics.mdf, 1)} unit="Hz" />
                <Stat label="Multi-Peak" value={pct(b.metrics.multiPeakRatio)} />
                <Stat label="Symmetry" value={pct(b.metrics.symmetryIndex, 0)} />
                <Stat label="基线疲劳概率" value={pct(b.metrics.fatigueProbability)} />
              </div>
              <div className="mt-3 text-xs text-dim">
                建立时间 {dateTime(b.createdAt)} · 策略 {b.strategy || 'AVERAGE_NORMAL_WINDOWS'}
                {b.sessionIds?.length ? ` · 来源 ${b.sessionIds.length} 个 Session` : ''}
              </div>
            </>
          )}
        </Card>

        <Card
          title="建立 / 重建基线"
          icon={<Hammer className="h-4 w-4" />}
          actions={
            <button className="btn btn-primary btn-sm" disabled={!picked.length || building} onClick={build}>
              {building && <Spinner className="h-3 w-3" />}建立基线（{picked.length}）
            </button>
          }
        >
          <div className="mb-2 text-xs text-dim">选择已结束的 Session · strategy = AVERAGE_NORMAL_WINDOWS</div>
          {finished.error && <ErrorBox error={finished.error} compact onRetry={finished.reload} />}
          {finished.loading && !finished.data && <Loading />}
          {finished.data && finished.data.records.length === 0 && <Empty text="暂无已结束的 Session" className="!py-6" />}
          <div className="max-h-[260px] space-y-1 overflow-y-auto pr-1">
            {finished.data?.records.map((s) => {
              const on = picked.includes(s.sessionId)
              return (
                <label key={s.sessionId} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition ${on ? 'border-lime/50 bg-lime/[0.06]' : 'border-line hover:border-white/20'}`}>
                  <input
                    type="checkbox"
                    className="accent-[#a6db50]"
                    checked={on}
                    onChange={() => setPicked((p) => (on ? p.filter((x) => x !== s.sessionId) : [...p, s.sessionId]))}
                  />
                  <span className="num flex-1 text-white">#{s.sessionId}</span>
                  <span className="num text-xs text-dim">{dateTime(s.startTime).slice(0, 16)}</span>
                  <span className="num text-xs text-dim">{duration(s.durationSeconds)}</span>
                </label>
              )
            })}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="当前 vs 个人基线" icon={<ListChecks className="h-4 w-4" />} actions={<span className="num text-[11px] text-dim">{sessionId ? `Session #${sessionId}` : '未选择 Session'}</span>}>
          {!sessionId && <Empty text="请先选择当前 Session" />}
          {sessionId && comp.error && <ErrorBox error={comp.error} compact onRetry={comp.reload} />}
          {sessionId && (
            <table className="table-x">
              <thead>
                <tr>
                  <th>指标</th>
                  <th className="text-right">当前</th>
                  <th className="text-right">个人基线</th>
                  <th className="text-right">变化</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => {
                  const ch = comp.data?.[r.cmp]
                  return (
                    <tr key={r.key}>
                      <td className="text-white">{r.name}</td>
                      <td className="num text-right">{r.fmt(current[r.key])} {r.unit && isNum(current[r.key]) ? <span className="text-dim">{r.unit}</span> : null}</td>
                      <td className="num text-right">{r.fmt(bm[r.key])}</td>
                      <td className="num text-right" style={{ color: isNum(ch) ? (Math.abs(ch) >= 10 ? C.warn : C.lime) : undefined }}>
                        {signedPct(ch)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="偏离幅度" icon={<BarChart3 className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">GET /sessions/{'{id}'}/baseline-comparison</span>}>
          {comp.data ? <EChart option={barOption} height={230} /> : <Empty text={sessionId ? '暂无对比数据' : '请先选择 Session'} />}
        </Card>
      </div>
      <Disclaimer className="mt-4" />
    </div>
  )
}
