'use client'
import { useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { ArrowDownRight, ArrowUpRight, BrainCircuit, ListTree, Radar, Sigma, Waves } from 'lucide-react'
import { api } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession, useLive } from '@/context/SessionContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, KV, Loading, NeedSession, PageHeader, Pager, Sparkline } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import Gauge from '@/components/charts/Gauge'
import { axis, base, C } from '@/components/charts/theme'
import { LABEL_TEXT, duration, fmt, isNum, pct, signedPct } from '@/lib/format'
import type { AnalysisWindow, BaselineComparison, FeatureSet } from '@/lib/types'

const PAGE_SIZE = 20

/** Fatigue-direction for each 伴随指标: +1 = rises with fatigue, -1 = falls. */
const COMPANION: { key: keyof BaselineComparison & string; name: string; dir: 1 | -1; note: string }[] = [
  { key: 'multiPeakChangePercent', name: 'Multi-Peak Ratio 多峰比例', dir: 1, note: '论文：疲劳时多峰弱肌电事件增多' },
  { key: 'mdfChangePercent', name: 'Median Frequency 中值频率', dir: -1, note: '疲劳时频谱向低频迁移' },
  { key: 'rmsChangePercent', name: 'RMS 均方根幅值', dir: 1, note: '运动单位募集增加' },
  { key: 'symmetryChangePercent', name: 'Left / Right Symmetry 对称性', dir: -1, note: '双侧负荷失衡' }
]

const RADAR_DIMS: { key: string; name: string; ref: number }[] = [
  { key: 'rms', name: 'RMS', ref: 0.5 },
  { key: 'mav', name: 'MAV', ref: 0.4 },
  { key: 'mdf', name: 'MDF', ref: 80 },
  { key: 'mnf', name: 'MNF', ref: 90 },
  { key: 'peakCount', name: 'Peak Count', ref: 15 },
  { key: 'multiPeakRatio', name: 'MPR', ref: 0.15 },
  { key: 'psa5to10', name: 'PSA 5–10 Hz', ref: 1 },
  { key: 'symmetryIndex', name: 'Symmetry', ref: 1 }
]

export default function AnalysisPage() {
  const { user } = useAuth()
  const { sessionId, session } = useCurrentSession()
  const live = useLive()
  const running = session?.status === 'RUNNING'
  const [page, setPage] = useState(1)
  const latest = useApi(() => (sessionId ? api.sessions.analysisLatest(sessionId) : null), [sessionId], { interval: running ? 3000 : 0 })
  const comp = useApi(() => (sessionId ? api.sessions.baselineComparison(sessionId).catch(() => null) : null), [sessionId], { interval: running ? 10000 : 0 })
  const baseline = useApi(() => (user ? api.users.baseline(user.userId).catch(() => null) : null), [user?.userId])
  const list = useApi(() => (sessionId ? api.sessions.analysis(sessionId, { page, pageSize: PAGE_SIZE }) : null), [sessionId, page], { interval: running ? 8000 : 0, keepPrevious: true })
  const first = useApi(() => (sessionId ? api.sessions.analysis(sessionId, { page: 1, pageSize: 1 }) : null), [sessionId])

  const a = latest.data
  const prob = live.ai?.fatigueProbability ?? a?.fatigueProbability
  const label = live.ai?.label ?? a?.label
  const conf = live.ai?.confidence ?? a?.confidence
  const model = live.ai?.modelVersion ?? a?.modelVersion
  const f: FeatureSet = useMemo(() => ({ ...(a?.features || {}), ...(live.features || {}) }), [a, live.features])

  const companions = useMemo(() => {
    const c = comp.data
    if (!c) return []
    return COMPANION.filter((x) => isNum(c[x.key]))
      .map((x) => {
        const v = c[x.key] as number
        const abnormal = Math.sign(v) === x.dir && Math.abs(v) >= 10
        return { ...x, v, abnormal }
      })
      .sort((p, q) => Number(q.abnormal) - Number(p.abnormal) || Math.abs(q.v) - Math.abs(p.v))
  }, [comp.data])

  const radar = useMemo<EChartsOption | null>(() => {
    const bm = baseline.data?.metrics
    const ref0 = first.data?.records?.[0]?.features
    const refSource = bm ? '个人基线' : ref0 ? '本 Session 首窗口' : '参考常数'
    const refOf = (k: string, dflt: number) => {
      const b = (bm as Record<string, number | undefined> | undefined)?.[k]
      if (isNum(b) && b !== 0) return b
      const r = ref0?.[k]
      if (isNum(r) && r !== 0) return r
      return dflt
    }
    const dims = RADAR_DIMS.filter((d) => isNum(f[d.key]))
    if (dims.length < 3) return null
    const cur = dims.map((d) => Math.min(2.5, Math.max(0, (f[d.key] as number) / refOf(d.key, d.ref))))
    return base({
      legend: { data: ['当前窗口', refSource], bottom: 0, top: 'auto', right: 'center' },
      tooltip: { trigger: 'item', backgroundColor: 'rgba(11,18,20,0.95)', borderColor: 'rgba(255,255,255,0.1)', textStyle: { color: '#e6eef0' } },
      radar: {
        indicator: dims.map((d) => ({ name: d.name, max: 2.5 })),
        radius: '66%',
        center: ['50%', '48%'],
        axisName: { color: C.text, fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        splitArea: { areaStyle: { color: ['rgba(255,255,255,0.01)', 'rgba(255,255,255,0.03)'] } },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } }
      },
      series: [
        {
          type: 'radar',
          data: [
            { name: refSource, value: dims.map(() => 1), lineStyle: { color: C.dim, type: 'dashed' }, itemStyle: { color: C.dim }, areaStyle: { opacity: 0 } },
            { name: '当前窗口', value: cur.map((v) => +v.toFixed(2)), lineStyle: { color: C.lime, width: 2 }, itemStyle: { color: C.lime }, areaStyle: { color: C.lime + '30' } }
          ]
        }
      ]
    })
  }, [f, baseline.data, first.data])

  const records = useMemo(() => list.data?.records || [], [list.data])
  const probOption = useMemo<EChartsOption>(() => {
    const sorted = [...records].sort((x, y) => x.windowStartMs - y.windowStartMs)
    return base({
      grid: { left: 40, right: 16, top: 16, bottom: 28 },
      xAxis: axis('s', { type: 'value', scale: true, splitLine: { show: false } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', min: 0, max: 1 }) as EChartsOption['yAxis'],
      series: [
        {
          type: 'line',
          name: 'P_fatigue',
          data: sorted.map((r) => [r.windowStartMs / 1000, r.fatigueProbability]),
          showSymbol: false,
          lineStyle: { color: C.teal, width: 2 },
          areaStyle: { color: C.teal + '18' }
        }
      ]
    })
  }, [records])

  if (!sessionId) return <NeedSession />

  const sorted = [...records].sort((x, y) => x.windowStartMs - y.windowStartMs)
  const sparkFor = (r: AnalysisWindow) => {
    const idx = sorted.findIndex((x) => x.analysisId === r.analysisId)
    return sorted.slice(Math.max(0, idx - 15), idx + 1).map((x) => x.fatigueProbability)
  }

  return (
    <div>
      <PageHeader code="03 · AI ANALYSIS" title="AI 分析中心" subtitle="多视图（时域 / 频域 / 小波低频 / 双侧协同）肌电分析 · 论文多视图三分支网络推理结果" />

      <div className="grid gap-5 xl:grid-cols-[340px_1fr_1fr]">
        <Card title="最新分类结果" icon={<BrainCircuit className="h-4 w-4" />}>
          {latest.error && !a && <ErrorBox error={latest.error} compact onRetry={latest.reload} />}
          {latest.loading && !a && <Loading />}
          {!a && !live.ai && !latest.loading && !latest.error && <Empty text="尚无 AI 分析窗口" />}
          {(a || live.ai) && (
            <>
              <Gauge value={prob} max={1} unit="%" label="Fatigue Probability" color={isNum(prob) && prob >= 0.5 ? C.danger : C.teal} height={170} />
              <div className="text-center">
                <Badge color={label === 'NORMAL' ? C.teal : C.danger} className="!text-sm">
                  {label ? LABEL_TEXT[label] || label : '—'}
                </Badge>
              </div>
              <div className="mt-4">
                <KV k="置信度 Confidence" v={pct(conf)} />
                <KV k="模型版本" v={<span className="text-lime">{model || '—'}</span>} />
                <KV k="窗口" v={a ? `${duration(a.windowStartMs / 1000)} – ${duration(a.windowEndMs / 1000)}` : '—'} />
              </div>
            </>
          )}
        </Card>

        <Card title="伴随异常指标" icon={<ListTree className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">vs 个人基线</span>}>
          <p className="mb-3 text-xs leading-5 text-dim">
            以下指标独立计算、与疲劳状态<b className="text-soft">伴随出现</b>，用于辅助理解，<b className="text-soft">并非</b> CNN 作出判断的原因。
          </p>
          {comp.loading && !comp.data && <Loading />}
          {!comp.loading && companions.length === 0 && (
            <Empty text="暂无基线对比数据" hint="需先在「个人基线中心」建立基线。" className="!py-6" />
          )}
          <ol className="space-y-2">
            {companions.map((c, i) => (
              <li
                key={c.key}
                className="flex items-center gap-3 rounded-xl border px-3 py-2"
                style={{ borderColor: c.abnormal ? '#f5b84155' : 'rgba(255,255,255,0.06)', background: c.abnormal ? '#f5b8410d' : undefined }}
              >
                <span className="num flex h-6 w-6 items-center justify-center rounded-full border border-line text-[11px] text-dim">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-white">{c.name}</div>
                  <div className="text-[11px] text-dim">{c.note}</div>
                </div>
                <span className="num flex items-center gap-1 text-sm" style={{ color: c.abnormal ? C.warn : C.text }}>
                  {c.v >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                  {signedPct(c.v)}
                </span>
              </li>
            ))}
          </ol>
        </Card>

        <Card title="多视图雷达" icon={<Radar className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">比值 · 参考 = 1</span>}>
          {radar ? <EChart option={radar} height={300} notMerge /> : <Empty text="特征不足以绘制雷达图" />}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-4">
        <Card title="时域 Time-domain" icon={<Waves className="h-4 w-4" />} eyebrow="View 1 · 通路 A">
          <KV k="RMS" v={`${fmt(f.rms ?? f.rmsLeft, 3)} mV`} />
          <KV k="MAV" v={fmt(f.mav, 3)} />
          <KV k="Waveform Length (WL)" v={fmt(f.wl, 2)} />
          <KV k="Zero Crossing (ZC)" v={fmt(f.zc, 0)} />
          <KV k="Peak Count" v={fmt(f.peakCount, 0)} />
          <KV k="Multi-Peak Ratio" v={pct(f.multiPeakRatio)} />
        </Card>
        <Card title="频域 Frequency-domain" icon={<Sigma className="h-4 w-4" />} eyebrow="View 2 · FFT">
          <KV k="MDF 中值频率" v={`${fmt(f.mdf ?? f.mdfLeft, 1)} Hz`} />
          <KV k="MNF 平均频率" v={`${fmt(f.mnf, 1)} Hz`} />
          <KV k="MDF · LEFT" v={`${fmt(f.mdfLeft, 1)} Hz`} />
          <KV k="MDF · RIGHT" v={`${fmt(f.mdfRight, 1)} Hz`} />
        </Card>
        <Card title="小波 / 低频 Wavelet" icon={<Waves className="h-4 w-4" />} eyebrow="View 3 · 通路 C">
          <div className="text-[11px] text-dim">5–10 Hz 功率谱面积 PSA（论文 Fig.5G 疲劳指标）</div>
          <div className="num mt-2 text-3xl font-light text-lime">{fmt(f.psa5to10, 4)}</div>
          <p className="mt-3 text-xs leading-5 text-dim">通路 C：原始信号去均值 + 20 Hz 低通。疲劳进程中 5–10 Hz 低频成分面积上升。</p>
        </Card>
        <Card title="双侧协同 Bilateral" icon={<Sigma className="h-4 w-4" />} eyebrow="View 4">
          <KV k="RMS L / R" v={`${fmt(f.rmsLeft, 3)} / ${fmt(f.rmsRight, 3)}`} />
          <KV k="Symmetry Index" v={fmt(f.symmetryIndex, 2)} />
          <KV k="Correlation" v={fmt(f.correlation, 2)} />
          <KV
            k="负荷侧"
            v={isNum(f.rmsLeft) && isNum(f.rmsRight) ? (Math.abs(f.rmsLeft - f.rmsRight) < 0.02 ? '均衡' : f.rmsRight > f.rmsLeft ? '右侧偏高' : '左侧偏高') : '—'}
          />
        </Card>
      </div>

      <Card
        title="分析窗口列表"
        icon={<ListTree className="h-4 w-4" />}
        className="mt-5"
        actions={<span className="num text-[11px] text-dim">{list.data ? `共 ${list.data.total} 个窗口` : ''}</span>}
      >
        {list.error && <ErrorBox error={list.error} compact onRetry={list.reload} />}
        {list.loading && !list.data && <Loading />}
        {records.length > 0 && <EChart option={probOption} height={140} />}
        {list.data && records.length === 0 && <Empty text="暂无分析窗口" />}
        {records.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="table-x">
              <thead>
                <tr>
                  <th>窗口</th>
                  <th>标签</th>
                  <th>P_fatigue</th>
                  <th>趋势</th>
                  <th>置信度</th>
                  <th>RMS</th>
                  <th>MDF</th>
                  <th>MPR</th>
                  <th>Peak</th>
                  <th>模型</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.analysisId}>
                    <td className="num">{duration(r.windowStartMs / 1000)}–{duration(r.windowEndMs / 1000)}</td>
                    <td>
                      <Badge color={r.label === 'NORMAL' ? C.teal : C.danger}>{r.label}</Badge>
                    </td>
                    <td className="num text-white">{pct(r.fatigueProbability)}</td>
                    <td>
                      <Sparkline values={sparkFor(r)} color={r.fatigueProbability >= 0.5 ? C.danger : C.teal} />
                    </td>
                    <td className="num">{pct(r.confidence)}</td>
                    <td className="num">{fmt(r.features?.rms, 3)}</td>
                    <td className="num">{fmt(r.features?.mdf, 1)}</td>
                    <td className="num">{pct(r.features?.multiPeakRatio)}</td>
                    <td className="num">{fmt(r.features?.peakCount, 0)}</td>
                    <td className="text-xs">{r.modelVersion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && <Pager page={page} pages={list.data.pages || 1} onChange={setPage} />}
      </Card>
      <Disclaimer className="mt-4" />
    </div>
  )
}
