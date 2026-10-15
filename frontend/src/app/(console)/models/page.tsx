'use client'
import { useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { BarChart3, Boxes, Crown, GitCompare, Plus, RotateCcw, Rocket } from 'lucide-react'
import { motion } from 'framer-motion'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, DataSourceBadge, Disclaimer, Empty, ErrorBox, Field, KV, Loading, Modal, PageHeader, Spinner } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { dateTime, fmt, isNum, pct } from '@/lib/format'
import type { ModelCompareItem, ModelInfo, ModelRegisterRequest } from '@/lib/types'

const METRIC_KEYS = ['accuracy', 'precision', 'recall', 'f1', 'auc'] as const
const isProd = (m: ModelInfo) => !!(m.production ?? m.isProduction)

const EMPTY: ModelRegisterRequest = {
  name: '',
  version: '',
  framework: 'MINDSPORE',
  task: 'FATIGUE_BINARY_CLASSIFICATION',
  modelPath: 'data/models/',
  datasetVersion: 'dataset-v1',
  metrics: { accuracy: 0, f1: 0 }
}

export default function ModelsPage() {
  const { hasRole } = useAuth()
  const canManage = hasRole('RESEARCHER', 'ADMIN')
  const { success, error: toastErr } = useToast()
  const list = useApi(() => api.models.list({ page: 1, pageSize: 50 }), [])
  const models = asList<ModelInfo>(list.data)
  const [sel, setSel] = useState<string[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [cmp, setCmp] = useState<ModelCompareItem[] | null>(null)
  const [cmpErr, setCmpErr] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<ModelRegisterRequest>(EMPTY)

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      success(ok)
      await list.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const compare = async () => {
    setBusy('compare')
    setCmpErr(null)
    try {
      const r = await api.models.compare(sel)
      setCmp(asList<ModelCompareItem>(r, 'models'))
    } catch (e) {
      setCmpErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const cmpOption = useMemo<EChartsOption | null>(() => {
    if (!cmp?.length) return null
    const label = (m: ModelCompareItem) => m.version || models.find((x) => x.modelId === m.modelId)?.version || m.modelId
    const val = (m: ModelCompareItem, k: string) => {
      const v = (m[k] as number | undefined) ?? (m.metrics as Record<string, number | undefined> | undefined)?.[k]
      return isNum(v) ? +(v * 100).toFixed(2) : null
    }
    return base({
      grid: { left: 44, right: 16, top: 40, bottom: 30 },
      legend: { data: cmp.map(label) },
      xAxis: axis(undefined, { type: 'category', data: ['Accuracy', 'Precision', 'Recall', 'F1', 'AUC'] }) as EChartsOption['xAxis'],
      yAxis: axis('%', { type: 'value', min: 0, max: 100 }) as EChartsOption['yAxis'],
      series: cmp.map((m, i) => ({
        name: label(m),
        type: 'bar' as const,
        data: METRIC_KEYS.map((k) => val(m, k)),
        barMaxWidth: 22,
        itemStyle: { color: [C.lime, C.teal, C.sky, C.warn, C.violet][i % 5], borderRadius: 4 }
      }))
    })
  }, [cmp, models])

  return (
    <div>
      <PageHeader
        code="10 · MODEL CENTER"
        title="模型管理中心"
        subtitle="论文多视图网络为生产主模型，1D CNN 与随机森林为对照基线；三者通过 ModelAdapter 接入，Java 不感知结构。指标以实际训练结果为准并标注数据来源。"
        actions={
          <>
            <button className="btn" disabled={sel.length < 2 || busy === 'compare'} onClick={compare}>
              {busy === 'compare' ? <Spinner /> : <GitCompare className="h-4 w-4" />}对比所选（{sel.length}）
            </button>
            {canManage && (
              <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setOpen(true) }}>
                <Plus className="h-4 w-4" />注册模型
              </button>
            )}
          </>
        }
      />
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && models.length === 0 && <Empty text="尚未注册任何模型" className="card" />}

      <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {models.map((m, i) => {
          const prod = isProd(m)
          const on = sel.includes(m.modelId)
          return (
            <motion.div
              key={m.modelId}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className={`card flex flex-col p-5 ${prod ? 'shadow-glow' : ''}`}
              style={prod ? { borderColor: '#a6db5066' } : undefined}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Boxes className="h-4 w-4 text-teal" />
                    <span className="num truncate text-lg text-white">{m.version}</span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-dim">{m.name}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {prod && <Badge color={C.lime}><Crown className="h-3 w-3" />PRODUCTION</Badge>}
                  <label className="flex cursor-pointer items-center gap-1 text-[11px] text-dim">
                    <input type="checkbox" className="accent-[#a6db50]" checked={on} onChange={() => setSel((s) => (on ? s.filter((x) => x !== m.modelId) : [...s, m.modelId]))} />
                    对比
                  </label>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge color={C.sky}>{m.framework}</Badge>
                {m.architecture && <Badge>{m.architecture}</Badge>}
                {m.fusion && <Badge>{m.fusion}</Badge>}
                <DataSourceBadge source={m.dataSource} />
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2 text-center">
                {METRIC_KEYS.map((k) => (
                  <div key={k} className="rounded-xl border border-line py-2">
                    <div className="text-[10px] uppercase text-dim">{k === 'accuracy' ? 'Acc' : k === 'precision' ? 'Prec' : k}</div>
                    <div className="num text-sm text-white">{k === 'auc' ? fmt(m.metrics?.[k], 3) : pct(m.metrics?.[k], 1)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 text-sm">
                <KV k="任务" v={<span className="text-xs">{m.task || '—'}</span>} />
                <KV k="数据集版本" v={m.datasetVersion || '—'} />
                {m.windowSize !== undefined && <KV k="Window" v={String(m.windowSize)} />}
                <KV k="训练 / 注册时间" v={<span className="text-xs">{dateTime(m.trainedAt || m.createdAt)}</span>} />
                <KV k="模型文件" v={<span className="block max-w-[200px] truncate text-xs">{m.modelPath || '—'}</span>} />
              </div>
              {canManage && (
                <div className="mt-auto flex gap-2 pt-4">
                  <button
                    className="btn btn-primary btn-sm flex-1"
                    disabled={prod || !!busy}
                    onClick={() => act(`p-${m.modelId}`, () => api.models.setProduction(m.modelId), `${m.version} 已设为生产模型`)}
                  >
                    {busy === `p-${m.modelId}` ? <Spinner className="h-3 w-3" /> : <Rocket className="h-3 w-3" />}设为生产
                  </button>
                  <button
                    className="btn btn-sm flex-1"
                    disabled={!!busy}
                    onClick={() => {
                      if (window.confirm(`回滚到 ${m.version}？`)) void act(`r-${m.modelId}`, () => api.models.rollback(m.modelId), '已回滚')
                    }}
                  >
                    {busy === `r-${m.modelId}` ? <Spinner className="h-3 w-3" /> : <RotateCcw className="h-3 w-3" />}回滚
                  </button>
                </div>
              )}
            </motion.div>
          )
        })}
      </div>

      {(cmp || cmpErr) && (
        <Card title="模型对比" icon={<BarChart3 className="h-4 w-4" />} className="mt-5" actions={<span className="text-[11px] text-dim">POST /models/compare</span>}>
          {cmpErr && <ErrorBox error={new Error(cmpErr)} compact />}
          {cmpOption ? <EChart option={cmpOption} height={320} notMerge /> : cmp && <Empty text="对比结果为空" />}
          {cmp && cmp.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {cmp.map((m) => (
                <span key={m.modelId} className="flex items-center gap-2 text-xs text-dim">
                  {m.version || m.modelId} <DataSourceBadge source={(m.dataSource as string) || models.find((x) => x.modelId === m.modelId)?.dataSource} />
                </span>
              ))}
            </div>
          )}
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="注册模型">
        <form
          className="grid grid-cols-2 gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api.models.register(form)
              success('模型已注册')
              setOpen(false)
              void list.reload()
            } catch (err) {
              toastErr(errMsg(err))
            }
          }}
        >
          <Field label="名称" className="col-span-2"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="版本 version"><input className="input" required placeholder="paper-multiview-v2" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
          <Field label="框架">
            <select className="input" value={form.framework} onChange={(e) => setForm({ ...form, framework: e.target.value })}>
              <option>MINDSPORE</option><option>SKLEARN</option><option>PYTORCH</option><option>ONNX</option>
            </select>
          </Field>
          <Field label="任务" className="col-span-2"><input className="input" value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} /></Field>
          <Field label="模型路径" className="col-span-2"><input className="input" value={form.modelPath} onChange={(e) => setForm({ ...form, modelPath: e.target.value })} /></Field>
          <Field label="数据集版本"><input className="input" value={form.datasetVersion} onChange={(e) => setForm({ ...form, datasetVersion: e.target.value })} /></Field>
          <div />
          {(['accuracy', 'f1', 'precision', 'recall', 'auc'] as const).map((k) => (
            <Field key={k} label={`${k}（0–1）`}>
              <input
                className="input"
                type="number"
                step="0.0001"
                min={0}
                max={1}
                value={form.metrics[k] ?? ''}
                onChange={(e) => setForm({ ...form, metrics: { ...form.metrics, [k]: e.target.value === '' ? undefined : Number(e.target.value) } })}
              />
            </Field>
          ))}
          <div className="col-span-2 flex justify-end gap-2 pt-2"><button type="button" className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary">注册</button></div>
        </form>
      </Modal>
      <Disclaimer className="mt-4" />
    </div>
  )
}
