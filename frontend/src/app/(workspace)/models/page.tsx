'use client'
// =============================================================================
// 模型管理 (/models) — registered models as hairline rows (version, framework, provenance, metrics), with
// production / rollback / compare. Metrics always sit next to their data source; nothing here claims accuracy
// for a model that was not trained on real data.
// =============================================================================
import { useState } from 'react'
import clsx from 'clsx'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { DISCLAIMER, dateTime, fmt, isNum, pct } from '@/lib/format'
import type { ModelCompareItem, ModelInfo, ModelRegisterRequest } from '@/lib/types'
import { confirmDialog,
  Button,
  DataSourceText,
  EmptyState,
  ErrorState,
  Field,
  INPUT_CLS,
  LoadingState,
  PageHeading,
  Section,
  Spinner
} from '@/components/workspace/ui'
import MultiViewDiagram from '@/components/workspace/MultiViewDiagram'
import { C } from '@/components/workspace/palette'

const METRICS = [
  { k: 'accuracy', label: 'Acc' },
  { k: 'precision', label: 'Prec' },
  { k: 'recall', label: 'Recall' },
  { k: 'f1', label: 'F1' },
  { k: 'auc', label: 'AUC' }
] as const
type MetricKey = (typeof METRICS)[number]['k']
const SERIES = [C.teal, C.teal700, C.teal400, C.lime, C.ink]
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
type Note = { ok: boolean; text: string } | null

function metricOf(m: ModelCompareItem, k: MetricKey): number | null {
  const v = (m[k] as number | undefined) ?? (m.metrics as Record<string, number | undefined> | undefined)?.[k]
  return isNum(v) ? v : null
}

function CompareChart({ items, label }: { items: ModelCompareItem[]; label: (m: ModelCompareItem) => string }) {
  const W = 760
  const H = 240
  const pad = { l: 36, r: 8, t: 12, b: 28 }
  const gw = (W - pad.l - pad.r) / METRICS.length
  const bw = Math.min(18, (gw - 24) / items.length)
  const y = (v: number) => pad.t + (1 - v) * (H - pad.t - pad.b)
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="模型指标对比">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={C.g200} />
            <text x={pad.l - 8} y={y(t) + 4} fontSize="10" textAnchor="end" fill={C.ink} fillOpacity="0.4">
              {t * 100}
            </text>
          </g>
        ))}
        {METRICS.map((mk, gi) => {
          const x0 = pad.l + gi * gw + (gw - bw * items.length - 4 * (items.length - 1)) / 2
          return (
            <g key={mk.k}>
              {items.map((m, i) => {
                const v = metricOf(m, mk.k)
                if (v === null) return null
                return <rect key={m.modelId} x={x0 + i * (bw + 4)} y={y(v)} width={bw} height={y(0) - y(v)} rx="2" fill={SERIES[i % SERIES.length]} />
              })}
              <text x={pad.l + gi * gw + gw / 2} y={H - 8} fontSize="11" textAnchor="middle" fill={C.ink} fillOpacity="0.55">
                {mk.label}
              </text>
            </g>
          )
        })}
      </svg>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {items.map((m, i) => (
          <li key={m.modelId} className="flex items-center gap-2 text-[13px] text-ink-2">
            <span className="h-2 w-2 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />
            {label(m)}
            <DataSourceText source={m.dataSource as string | undefined} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function RegisterForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<ModelRegisterRequest>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <form
      className="border-y border-rule py-6"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setErr(null)
        try {
          await api.models.register(form)
          onDone()
        } catch (x) {
          setErr(errMsg(x))
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <Field label="名称" className="md:col-span-2">
          <input className={INPUT_CLS} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="版本">
          <input className={INPUT_CLS} required placeholder="paper-multiview-v2" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
        </Field>
        <Field label="框架">
          <select className={INPUT_CLS} value={form.framework} onChange={(e) => setForm({ ...form, framework: e.target.value })}>
            <option>MINDSPORE</option>
            <option>SKLEARN</option>
            <option>PYTORCH</option>
            <option>ONNX</option>
          </select>
        </Field>
        <Field label="任务" className="md:col-span-2">
          <input className={INPUT_CLS} value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} />
        </Field>
        <Field label="模型路径">
          <input className={INPUT_CLS} value={form.modelPath} onChange={(e) => setForm({ ...form, modelPath: e.target.value })} />
        </Field>
        <Field label="数据集版本">
          <input className={INPUT_CLS} value={form.datasetVersion} onChange={(e) => setForm({ ...form, datasetVersion: e.target.value })} />
        </Field>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-5">
        {METRICS.map(({ k, label }) => (
          <Field key={k} label={`${label}（0–1）`}>
            <input
              className={clsx(INPUT_CLS, 'tabular-nums')}
              type="number"
              step="0.0001"
              min={0}
              max={1}
              value={form.metrics[k] ?? ''}
              onChange={(e) => setForm({ ...form, metrics: { ...form.metrics, [k]: e.target.value === '' ? undefined : Number(e.target.value) } })}
            />
          </Field>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy && <Spinner className="h-3.5 w-3.5" />}注册
        </Button>
        <Button variant="ghost" type="button" onClick={onCancel}>
          取消
        </Button>
        {err && <span className="text-[13px] text-err">{err}</span>}
      </div>
    </form>
  )
}

export default function ModelsPage() {
  const { hasRole } = useAuth()
  const canManage = hasRole('RESEARCHER', 'ADMIN')
  const canSwitch = hasRole('ADMIN')
  const list = useApi(() => api.models.list({ page: 1, pageSize: 50 }), [])
  const models = asList<ModelInfo>(list.data)
  const [sel, setSel] = useState<string[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<Note>(null)
  const [cmp, setCmp] = useState<ModelCompareItem[] | null>(null)
  const [cmpErr, setCmpErr] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    setNote(null)
    try {
      await fn()
      setNote({ ok: true, text: ok })
      await list.reload()
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
    } finally {
      setBusy(null)
    }
  }

  const compare = async () => {
    setBusy('compare')
    setCmpErr(null)
    try {
      setCmp(asList<ModelCompareItem>(await api.models.compare(sel), 'models'))
    } catch (e) {
      setCmpErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const label = (m: ModelCompareItem) => m.version || models.find((x) => x.modelId === m.modelId)?.version || m.modelId
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <div className="space-y-14">
      <PageHeading
        title="模型管理"
        subtitle="三个模型（论文多视图网络、1D CNN、随机森林）都只用仿真数据训练，没有真实受试者数据，也不再追加训练。线上使用标有「生产模型」的那个。表中指标来自仿真数据上按受试者分组的五折评估，只说明流程可用，不代表真实人群的准确率，也不能和论文的 95% / 81.67% 直接比较。"
        actions={
          <>
            <Button variant="secondary" disabled={sel.length < 2 || busy === 'compare'} onClick={compare}>
              {busy === 'compare' && <Spinner className="h-3.5 w-3.5" />}对比所选（{sel.length}）
            </Button>
            {canManage && !open && models.length > 0 && <Button onClick={() => setOpen(true)}>注册模型</Button>}
          </>
        }
      />

      <Section title="论文网络结构" meta="多视图分支网络 · 结构示意 · 未作为生产模型，线上使用的模型以下方列表为准">
        <MultiViewDiagram />
      </Section>

      {open && (
        <Section title="注册模型">
          <RegisterForm
            onCancel={() => setOpen(false)}
            onDone={() => {
              setOpen(false)
              setNote({ ok: true, text: '模型已注册。' })
              void list.reload()
            }}
          />
        </Section>
      )}

      <Section title="已注册模型" meta={list.data ? `${models.length} 个` : undefined}>
        {note && <p className={clsx('mb-4 text-[13px]', note.ok ? 'text-ink-3' : 'text-err')}>{note.text}</p>}
        {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
        {list.loading && !list.data && <LoadingState />}
        {list.data && models.length === 0 && <EmptyState art="data" title="尚未注册任何模型" hint="注册一个模型版本后，可以把它设为生产模型，或与其他版本对比评估结果。" action={canManage && !open ? <Button onClick={() => setOpen(true)}>注册模型</Button> : undefined} />}
        {models.length > 0 && (
          <ul className="divide-y divide-rule">
            {models.map((m) => {
              const prod = isProd(m)
              return (
                <li key={m.modelId} className="group px-3 py-5 transition-colors hover:bg-g-100">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`对比 ${m.version}`}
                      className="mt-1.5 h-3.5 w-3.5 accent-teal"
                      checked={sel.includes(m.modelId)}
                      onChange={() => toggle(m.modelId)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-[15px] font-medium tabular-nums text-ink">{m.version}</span>
                        {prod && (
                          <span className="inline-flex items-center gap-1.5 text-[12px] text-teal">
                            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
                            生产模型
                          </span>
                        )}
                        <DataSourceText source={m.dataSource} />
                      </div>
                      <p className="mt-1 truncate text-[13px] text-ink-3">
                        {[m.name, m.framework, m.architecture, m.fusion].filter(Boolean).join(' · ')}
                      </p>
                      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
                        {METRICS.map(({ k, label: l }) => (
                          <div key={k} className="flex items-baseline gap-1.5">
                            <dt className="text-[12px] text-ink-3">{l}</dt>
                            <dd className="text-[14px] tabular-nums text-ink">{k === 'auc' ? fmt(m.metrics?.[k], 3) : pct(m.metrics?.[k], 1)}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="mt-2 text-[12px] text-ink-3">
                        {[
                          m.task,
                          m.datasetVersion && `数据集 ${m.datasetVersion}`,
                          m.windowSize !== undefined && `窗口 ${m.windowSize}`,
                          dateTime(m.trainedAt || m.createdAt),
                          m.modelPath
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {canSwitch && (
                      <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                        {!prod && (
                          <Button
                            variant="ghost"
                            disabled={!!busy}
                            onClick={() => act(`p-${m.modelId}`, () => api.models.setProduction(m.modelId), `${m.version} 已设为生产模型。`)}
                          >
                            {busy === `p-${m.modelId}` && <Spinner className="h-3.5 w-3.5" />}设为生产
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          disabled={!!busy}
                          onClick={() => {
                            void confirmDialog({ title: `回滚到 ${m.version}？`, body: '生产模型会切换到这个版本，之后的推理都使用它。', confirmText: '回滚', danger: true }).then((ok) => {
                              if (ok) void act(`r-${m.modelId}`, () => api.models.rollback(m.modelId), `已回滚到 ${m.version}。`)
                            })
                          }}
                        >
                          {busy === `r-${m.modelId}` && <Spinner className="h-3.5 w-3.5" />}回滚
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      {(cmp || cmpErr) && (
        <Section title="指标对比" meta="单位 %">
          {cmpErr && <ErrorState message={cmpErr} />}
          {cmp && (cmp.length ? <CompareChart items={cmp} label={label} /> : <EmptyState title="对比结果为空" hint="所选模型还没有评估结果，先在「科研」中运行交叉验证。" />)}
        </Section>
      )}

      <p className="text-[12px] text-ink-3">{DISCLAIMER}</p>
    </div>
  )
}
