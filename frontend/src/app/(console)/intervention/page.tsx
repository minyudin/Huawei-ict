'use client'
import { useEffect, useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { ArrowRight, CheckCircle2, HeartPulse, Play, Plus, Sparkles } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Disclaimer, Empty, ErrorBox, Field, Loading, Modal, NeedSession, PageHeader, Spinner } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { INTERVENTION_TYPES, dateTime, fmt, isNum, pct, signedPct } from '@/lib/format'
import type { Intervention, InterventionCreateRequest, InterventionSnapshot } from '@/lib/types'

const STATUS_COLOR: Record<string, string> = {
  SUGGESTED: C.warn,
  PENDING: C.warn,
  IN_PROGRESS: C.sky,
  STARTED: C.sky,
  COMPLETED: C.lime,
  CANCELLED: C.dim
}

const METRICS: { key: string; name: string; show: (v?: number) => string; better: -1 | 1 }[] = [
  { key: 'riskScore', name: 'Risk Score', show: (v) => fmt(v, 0), better: -1 },
  { key: 'fatigueProbability', name: '疲劳概率', show: (v) => pct(v), better: -1 },
  { key: 'rmsChangePercent', name: 'RMS 较基线', show: (v) => signedPct(v, 0), better: -1 },
  { key: 'symmetryIndex', name: '左右对称性', show: (v) => pct(v, 0), better: 1 }
]

export default function InterventionPage() {
  const { hasRole } = useAuth()
  const { sessionId } = useCurrentSession()
  const { success, error: toastErr } = useToast()
  const list = useApi(() => (sessionId ? api.sessions.interventions(sessionId) : null), [sessionId], { interval: 10000, keepPrevious: true })
  const items = useMemo(
    () => asList<Intervention>(list.data).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
    [list.data]
  )
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    if (!selected && items.length) setSelected((items.find((i) => i.status === 'COMPLETED') || items[0]).interventionId)
  }, [items, selected])
  const comparison = useApi(() => (selected ? api.interventions.comparison(selected) : null), [selected])
  const [busy, setBusy] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<InterventionCreateRequest>({
    type: 'STAND_AND_STRETCH',
    title: '建议起身活动',
    content: '已连续久坐较长时间，建议站立活动 3–5 分钟，做腰背伸展。',
    durationMinutes: 5
  })

  const act = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id)
    try {
      await fn()
      success(ok)
      await list.reload()
      if (id === selected) void comparison.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const c = comparison.data
  const cmpOption = useMemo<EChartsOption | null>(() => {
    if (!c) return null
    const rows = METRICS.filter((m) => isNum(c.before?.[m.key]) || isNum(c.after?.[m.key]))
    const scale = (k: string, v?: number) => (isNum(v) ? (k === 'fatigueProbability' || k === 'symmetryIndex' ? +(v * 100).toFixed(1) : +v.toFixed(1)) : null)
    return base({
      grid: { left: 40, right: 16, top: 30, bottom: 30 },
      legend: { data: ['干预前 Before', '干预后 After'] },
      xAxis: axis(undefined, { type: 'category', data: rows.map((r) => r.name), axisLabel: { color: C.text } }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value' }) as EChartsOption['yAxis'],
      series: [
        { name: '干预前 Before', type: 'bar', data: rows.map((r) => scale(r.key, c.before?.[r.key])), itemStyle: { color: C.danger, borderRadius: 4 }, barWidth: 18 },
        { name: '干预后 After', type: 'bar', data: rows.map((r) => scale(r.key, c.after?.[r.key])), itemStyle: { color: C.lime, borderRadius: 4 }, barWidth: 18 }
      ]
    })
  }, [c])

  if (!sessionId) return <NeedSession />

  const riskDrop = c ? (isNum(c.improvement?.riskScore) ? c.improvement.riskScore : isNum(c.before?.riskScore) && isNum(c.after?.riskScore) ? c.after.riskScore - c.before.riskScore : null) : null
  const symGain = c ? (isNum(c.improvement?.symmetryIndex) ? c.improvement.symmetryIndex : isNum(c.before?.symmetryIndex) && isNum(c.after?.symmetryIndex) ? c.after.symmetryIndex - c.before.symmetryIndex : null) : null

  return (
    <div>
      <PageHeader
        code="07 · INTERVENTION FEEDBACK"
        title="干预反馈中心"
        subtitle="Observe → Assess → Intervene → Verify：风险触发干预建议，执行后重新采集并量化前后差异。"
        actions={
          <button className="btn btn-primary" onClick={() => setOpen(true)} title={hasRole('RESEARCHER', 'ADMIN') ? '' : '契约规定手动创建面向管理员/研究人员，普通用户可能返回 1003'}>
            <Plus className="h-4 w-4" />手动创建干预
          </button>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <Card title="干预记录" icon={<HeartPulse className="h-4 w-4" />} bodyClass="!p-3">
          {list.error && <ErrorBox error={list.error} compact onRetry={list.reload} />}
          {list.loading && !list.data && <Loading />}
          {list.data && items.length === 0 && <Empty text="本 Session 暂无干预建议" hint="风险连续升高时 Risk Engine 会自动生成。" />}
          <div className="space-y-2">
            {items.map((i) => {
              const st = String(i.status).toUpperCase()
              const canStart = ['SUGGESTED', 'PENDING', 'CREATED', 'NEW'].includes(st)
              const canComplete = ['IN_PROGRESS', 'STARTED'].includes(st)
              return (
                <div
                  key={i.interventionId}
                  onClick={() => setSelected(i.interventionId)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${selected === i.interventionId ? 'border-lime/50 bg-lime/[0.05]' : 'border-line hover:border-white/20'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm text-white">{i.title}</div>
                    <Badge color={STATUS_COLOR[st] || C.dim}>{i.status}</Badge>
                  </div>
                  <div className="mt-1 text-xs leading-5 text-soft">{i.content}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-dim">
                    <span>{INTERVENTION_TYPES[i.type] || i.type}</span>
                    {isNum(i.durationMinutes) && <span>· {i.durationMinutes} min</span>}
                    {i.source && <span>· {i.source}</span>}
                    <span>· {dateTime(i.createdAt)}</span>
                    <span className="ml-auto flex gap-2" onClick={(e) => e.stopPropagation()}>
                      {canStart && (
                        <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => act(i.interventionId, () => api.interventions.start(i.interventionId), '已开始干预')}>
                          {busy === i.interventionId ? <Spinner className="h-3 w-3" /> : <Play className="h-3 w-3" />}开始
                        </button>
                      )}
                      {canComplete && (
                        <button className="btn btn-sm btn-teal" disabled={!!busy} onClick={() => act(i.interventionId, () => api.interventions.complete(i.interventionId), '干预已完成，正在复测对比')}>
                          {busy === i.interventionId ? <Spinner className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}完成
                        </button>
                      )}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card title="干预前后对比" icon={<Sparkles className="h-4 w-4" />} actions={selected && <span className="num text-[11px] text-dim">#{selected}</span>}>
          {!selected && <Empty text="选择左侧一条干预记录查看对比" />}
          {selected && comparison.loading && !c && <Loading />}
          {selected && comparison.error && <ErrorBox error={comparison.error} compact onRetry={comparison.reload} />}
          {c && (
            <>
              {(isNum(riskDrop) || isNum(symGain)) && (
                <div className="mb-5 rounded-2xl border border-lime/30 bg-gradient-to-r from-lime/[0.10] to-teal/[0.05] p-4 text-sm leading-6 text-white">
                  {isNum(riskDrop) && (riskDrop < 0 ? (
                    <>本次干预后风险评分下降 <b className="num text-xl text-lime">{Math.abs(Math.round(riskDrop))}</b> 分</>
                  ) : (
                    <>本次干预后风险评分变化 <b className="num text-xl text-warn">{signedPct(riskDrop, 0).replace('%', '')}</b> 分</>
                  ))}
                  {isNum(symGain) && (
                    <>
                      {isNum(riskDrop) ? '，' : ''}左右腰肌平衡程度{symGain >= 0 ? '恢复' : '变化'} <b className="num text-xl text-lime">{Math.abs(symGain * 100).toFixed(0)}%</b>
                    </>
                  )}
                  。
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr]">
                <Snapshot title="Before Intervention" color={C.danger} s={c.before} />
                <div className="hidden items-center md:flex">
                  <ArrowRight className="h-6 w-6 text-dim" />
                </div>
                <Snapshot title="After Intervention" color={C.lime} s={c.after} compare={c.before} />
              </div>
              {cmpOption && <EChart option={cmpOption} height={240} className="mt-5" />}
            </>
          )}
        </Card>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="手动创建干预建议">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              const r = await api.sessions.createIntervention(sessionId, form)
              success('干预建议已创建')
              setOpen(false)
              await list.reload()
              if (r?.interventionId) setSelected(r.interventionId)
            } catch (err) {
              toastErr(errMsg(err))
            }
          }}
        >
          <Field label="类型 type">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(INTERVENTION_TYPES).map(([k, v]) => (
                <option key={k} value={k}>{v} · {k}</option>
              ))}
            </select>
          </Field>
          <Field label="标题">
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </Field>
          <Field label="内容">
            <textarea className="input min-h-[80px]" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} required />
          </Field>
          <Field label="建议时长（分钟）">
            <input className="input" type="number" min={1} max={60} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setOpen(false)}>取消</button>
            <button className="btn btn-primary">创建</button>
          </div>
        </form>
      </Modal>
      <Disclaimer className="mt-4" />
    </div>
  )
}

function Snapshot({ title, color, s, compare }: { title: string; color: string; s?: InterventionSnapshot; compare?: InterventionSnapshot }) {
  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: color + '44', background: color + '08' }}>
      <div className="text-[11px] uppercase tracking-[0.16em]" style={{ color }}>{title}</div>
      <div className="mt-3 space-y-2">
        {METRICS.map((m) => {
          const v = s?.[m.key]
          const p = compare?.[m.key]
          const good = isNum(v) && isNum(p) ? Math.sign(v - p) === m.better : null
          return (
            <div key={m.key} className="flex items-baseline justify-between text-sm">
              <span className="text-dim">{m.name}</span>
              <span className="num text-lg text-white" style={good === true ? { color: '#a6db50' } : undefined}>
                {m.show(v)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
