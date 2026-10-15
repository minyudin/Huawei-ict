'use client'
import { useEffect, useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { Beaker, Database, FlaskConical, Grid3x3, LineChart, Lock, Pencil, Play, Plus, Sigma, Trash2, Users } from 'lucide-react'
import { api, asList, asPage, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, DataSourceBadge, Disclaimer, Empty, ErrorBox, Field, KV, Loading, Modal, PageHeader, Pager, Spinner, Stat, Tabs } from '@/components/ui'
import { SessionSelect } from '@/components/shell/SessionPicker'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { dateTime, duration, fmt, isNum, pct } from '@/lib/format'
import type { Ablation, Dataset, Evaluation, Experiment, ExperimentInput, FeatureRow, FeatureSet, ModelInfo, Subject, SubjectInput } from '@/lib/types'

type Tab = 'overview' | 'experiments' | 'subjects' | 'datasets' | 'evaluation' | 'ablation' | 'features'

export default function ResearchPage() {
  const { hasRole, user } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')
  if (user && !hasRole('RESEARCHER', 'ADMIN')) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-20 text-center">
        <Lock className="h-8 w-8 text-dim" />
        <div className="text-lg text-white">科研实验中心仅对 RESEARCHER / ADMIN 开放</div>
        <div className="text-sm text-dim">请使用 researcher / research123 或 admin / admin123 登录。</div>
      </div>
    )
  }
  return (
    <div>
      <PageHeader
        code="09 · RESEARCH CENTER"
        title="科研实验中心"
        subtitle="受试者、实验、数据集、模型评估（分层五折 + SMOTE）与多视图融合消融实验（论文 Table S2 对照）。所有精度指标必须标注数据来源。"
      />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: '概览' },
          { key: 'experiments', label: '实验' },
          { key: 'subjects', label: '受试者' },
          { key: 'datasets', label: '数据集' },
          { key: 'evaluation', label: '模型评估' },
          { key: 'ablation', label: '消融实验' },
          { key: 'features', label: '特征浏览' }
        ]}
      />
      {tab === 'overview' && <OverviewTab />}
      {tab === 'experiments' && <ExperimentsTab />}
      {tab === 'subjects' && <SubjectsTab />}
      {tab === 'datasets' && <DatasetsTab />}
      {tab === 'evaluation' && <EvaluationTab />}
      {tab === 'ablation' && <AblationTab />}
      {tab === 'features' && <FeaturesTab />}
      <Disclaimer className="mt-6" />
    </div>
  )
}

// ---------------------------------------------------------------------------
function OverviewTab() {
  const ov = useApi(() => api.research.overview(), [])
  const o = ov.data
  const dist = useMemo(() => o?.labelDistribution || {}, [o])
  const pie = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      tooltip: { trigger: 'item', backgroundColor: 'rgba(11,18,20,0.95)', borderColor: 'rgba(255,255,255,0.1)', textStyle: { color: '#e6eef0' } },
      legend: { bottom: 0, textStyle: { color: C.text } },
      series: [
        {
          type: 'pie',
          radius: ['50%', '72%'],
          center: ['50%', '45%'],
          itemStyle: { borderColor: '#0b1214', borderWidth: 3 },
          label: { color: C.text, formatter: '{b}\n{d}%' },
          data: Object.entries(dist).map(([k, v]) => ({ name: k, value: v, itemStyle: { color: k === 'NORMAL' ? C.teal : k === 'FATIGUE' ? C.danger : C.warn } }))
        }
      ]
    }),
    [dist]
  )
  if (ov.error) return <ErrorBox error={ov.error} onRetry={ov.reload} />
  if (ov.loading && !o) return <Loading />
  if (!o) return null
  const numeric = Object.entries(o).filter(([, v]) => isNum(v))
  const LBL: Record<string, string> = {
    subjectCount: '受试者',
    sessionCount: 'Session',
    windowCount: '分析窗口',
    experimentCount: '实验',
    datasetCount: '数据集',
    modelCount: '模型'
  }
  return (
    <div className="space-y-5">
      <div className="flex justify-end"><DataSourceBadge source={o.dataSource as string} large /></div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {numeric.map(([k, v]) => <Stat key={k} label={LBL[k] || k} value={(v as number).toLocaleString()} />)}
      </div>
      <Card title="标签分布 Label distribution" icon={<Sigma className="h-4 w-4" />}>
        {Object.keys(dist).length ? <EChart option={pie} height={300} /> : <Empty text="暂无标签统计" />}
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
const EMPTY_EXP: ExperimentInput = { name: '', protocol: 'PROLONGED_SITTING', description: '', datasetVersion: 'dataset-v1' }

function ExperimentsTab() {
  const { success, error: toastErr } = useToast()
  const [page, setPage] = useState(1)
  const list = useApi(() => api.research.experiments({ page, pageSize: 15 }), [page])
  const [edit, setEdit] = useState<{ id: string | null; form: ExperimentInput } | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const detail = useApi(() => (detailId ? api.research.experiment(detailId) : null), [detailId])
  const p = asPage<Experiment>(list.data)

  const save = async () => {
    if (!edit) return
    try {
      if (edit.id) await api.research.updateExperiment(edit.id, edit.form)
      else await api.research.createExperiment(edit.form)
      success(edit.id ? '实验已更新' : '实验已创建')
      setEdit(null)
      void list.reload()
    } catch (e) {
      toastErr(errMsg(e))
    }
  }

  return (
    <Card
      title="实验 Experiments"
      icon={<Beaker className="h-4 w-4" />}
      actions={<button className="btn btn-primary btn-sm" onClick={() => setEdit({ id: null, form: EMPTY_EXP })}><Plus className="h-3 w-3" />新建实验</button>}
    >
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && p.records.length === 0 && <Empty text="暂无实验" />}
      {p.records.length > 0 && (
        <table className="table-x">
          <thead>
            <tr><th>名称</th><th>协议</th><th>数据集版本</th><th>创建时间</th><th className="text-right">操作</th></tr>
          </thead>
          <tbody>
            {p.records.map((e) => (
              <tr key={e.experimentId}>
                <td className="text-white">
                  <button className="hover:text-lime" onClick={() => setDetailId(e.experimentId)}>{e.name}</button>
                  {e.description && <div className="text-[11px] text-dim">{e.description}</div>}
                </td>
                <td className="text-xs">{e.protocol}</td>
                <td className="text-xs">{e.datasetVersion || '—'}</td>
                <td className="num text-xs">{dateTime(e.createdAt)}</td>
                <td className="text-right">
                  <button className="btn btn-ghost btn-sm" onClick={() => setDetailId(e.experimentId)}>详情</button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEdit({ id: e.experimentId, form: { name: e.name, protocol: e.protocol, description: e.description || '', datasetVersion: e.datasetVersion || '' } })}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    className="btn btn-ghost btn-sm text-danger"
                    onClick={async () => {
                      if (!window.confirm(`删除实验「${e.name}」？`)) return
                      try {
                        await api.research.deleteExperiment(e.experimentId)
                        success('已删除')
                        void list.reload()
                      } catch (err) {
                        toastErr(errMsg(err))
                      }
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager page={page} pages={p.pages} onChange={setPage} />

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? '编辑实验' : '新建实验'}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <Field label="名称"><input className="input" required value={edit.form.name} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, name: e.target.value } })} /></Field>
            <Field label="协议 protocol"><input className="input" value={edit.form.protocol} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, protocol: e.target.value } })} /></Field>
            <Field label="数据集版本"><input className="input" value={edit.form.datasetVersion} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, datasetVersion: e.target.value } })} /></Field>
            <Field label="描述"><textarea className="input" value={edit.form.description} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, description: e.target.value } })} /></Field>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setEdit(null)}>取消</button><button className="btn btn-primary">保存</button></div>
          </form>
        )}
      </Modal>

      <Modal open={!!detailId} onClose={() => setDetailId(null)} title="实验详情" width="max-w-2xl">
        {detail.loading && <Loading />}
        {detail.error && <ErrorBox error={detail.error} compact />}
        {detail.data && (
          <div>
            <KV k="名称" v={detail.data.name} />
            <KV k="协议" v={detail.data.protocol} />
            <KV k="数据集版本" v={detail.data.datasetVersion || '—'} />
            <KV k="受试者" v={detail.data.subjects?.length ?? detail.data.subjectCount ?? 0} />
            <KV k="Session" v={detail.data.sessions?.length ?? detail.data.sessionCount ?? 0} />
            <KV k="模型" v={detail.data.models?.map((m) => m.version).join(', ') || '—'} />
            {(detail.data.evaluation || detail.data.evaluations?.[0]) && (
              <div className="mt-3 rounded-xl border border-line p-3">
                <div className="mb-2 flex items-center justify-between text-xs text-dim">评估摘要 <DataSourceBadge source={(detail.data.evaluation || detail.data.evaluations![0]).dataSource} /></div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <span>Acc {pct((detail.data.evaluation || detail.data.evaluations![0]).accuracy)}</span>
                  <span>F1 {pct((detail.data.evaluation || detail.data.evaluations![0]).f1)}</span>
                  <span>AUC {fmt((detail.data.evaluation || detail.data.evaluations![0]).auc, 3)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </Card>
  )
}

// ---------------------------------------------------------------------------
const EMPTY_SUBJ: SubjectInput = { subjectCode: '', gender: 'MALE', age: 22, heightCm: 175, weightKg: 65, groupName: 'healthy', remarks: '' }

function SubjectsTab() {
  const { success, error: toastErr } = useToast()
  const [page, setPage] = useState(1)
  const [group, setGroup] = useState('')
  const list = useApi(() => api.subjects.list({ page, pageSize: 15, groupName: group || undefined }), [page, group])
  const p = asPage<Subject>(list.data)
  const [edit, setEdit] = useState<{ id: string | null; form: SubjectInput } | null>(null)
  const set = (k: keyof SubjectInput, v: string | number) => edit && setEdit({ ...edit, form: { ...edit.form, [k]: v } })

  const save = async () => {
    if (!edit) return
    try {
      if (edit.id) await api.subjects.update(edit.id, edit.form)
      else await api.subjects.create(edit.form)
      success('已保存')
      setEdit(null)
      void list.reload()
    } catch (e) {
      toastErr(errMsg(e))
    }
  }

  return (
    <Card
      title="受试者 Subjects"
      icon={<Users className="h-4 w-4" />}
      actions={
        <>
          <input className="input !w-40 !py-1.5" placeholder="按分组筛选" value={group} onChange={(e) => { setPage(1); setGroup(e.target.value) }} />
          <button className="btn btn-primary btn-sm" onClick={() => setEdit({ id: null, form: EMPTY_SUBJ })}><Plus className="h-3 w-3" />新增</button>
        </>
      }
    >
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && p.records.length === 0 && <Empty text="暂无受试者" />}
      {p.records.length > 0 && (
        <table className="table-x">
          <thead><tr><th>编号</th><th>性别</th><th>年龄</th><th>身高</th><th>体重</th><th>分组</th><th>备注</th><th /></tr></thead>
          <tbody>
            {p.records.map((s) => (
              <tr key={s.subjectId}>
                <td className="num text-white">{s.subjectCode}</td>
                <td>{s.gender}</td>
                <td className="num">{s.age ?? '—'}</td>
                <td className="num">{s.heightCm ?? '—'}</td>
                <td className="num">{s.weightKg ?? '—'}</td>
                <td><Badge color={C.teal}>{s.groupName || '—'}</Badge></td>
                <td className="text-xs">{s.remarks}</td>
                <td className="text-right">
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ id: s.subjectId, form: { subjectCode: s.subjectCode, gender: s.gender, age: s.age, heightCm: s.heightCm, weightKg: s.weightKg, groupName: s.groupName, remarks: s.remarks } })}>
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    className="btn btn-ghost btn-sm text-danger"
                    onClick={async () => {
                      if (!window.confirm(`删除受试者 ${s.subjectCode}？`)) return
                      try {
                        await api.subjects.remove(s.subjectId)
                        success('已删除')
                        void list.reload()
                      } catch (e) {
                        toastErr(errMsg(e))
                      }
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager page={page} pages={p.pages} onChange={setPage} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? '编辑受试者' : '新增受试者'}>
        {edit && (
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <Field label="编号 subjectCode" className="col-span-2"><input className="input" required value={edit.form.subjectCode} onChange={(e) => set('subjectCode', e.target.value)} /></Field>
            <Field label="性别">
              <select className="input" value={edit.form.gender} onChange={(e) => set('gender', e.target.value)}>
                <option value="MALE">MALE</option><option value="FEMALE">FEMALE</option><option value="OTHER">OTHER</option>
              </select>
            </Field>
            <Field label="年龄"><input className="input" type="number" value={edit.form.age ?? ''} onChange={(e) => set('age', Number(e.target.value))} /></Field>
            <Field label="身高 cm"><input className="input" type="number" value={edit.form.heightCm ?? ''} onChange={(e) => set('heightCm', Number(e.target.value))} /></Field>
            <Field label="体重 kg"><input className="input" type="number" value={edit.form.weightKg ?? ''} onChange={(e) => set('weightKg', Number(e.target.value))} /></Field>
            <Field label="分组" className="col-span-2"><input className="input" value={edit.form.groupName ?? ''} onChange={(e) => set('groupName', e.target.value)} /></Field>
            <Field label="备注" className="col-span-2"><textarea className="input" value={edit.form.remarks ?? ''} onChange={(e) => set('remarks', e.target.value)} /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setEdit(null)}>取消</button><button className="btn btn-primary">保存</button></div>
          </form>
        )}
      </Modal>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function DatasetsTab() {
  const { success, error: toastErr } = useToast()
  const list = useApi(() => api.research.datasets(), [])
  const items = asList<Dataset>(list.data)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', version: 'dataset-v1', path: 'data/processed/dataset-v1', dataSource: 'SIMULATED', description: '' })
  return (
    <Card title="数据集 Datasets" icon={<Database className="h-4 w-4" />} actions={<button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Plus className="h-3 w-3" />登记数据集</button>}>
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && items.length === 0 && <Empty text="暂无数据集元数据" />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((d) => (
          <div key={d.datasetId} className="rounded-2xl border border-line p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-white">{d.name || d.version || d.datasetVersion}</div>
                <div className="num text-[11px] text-dim">{d.version || d.datasetVersion} · {dateTime(d.createdAt)}</div>
              </div>
              <DataSourceBadge source={d.dataSource} />
            </div>
            <div className="mt-3">
              <KV k="样本量" v={(d.sampleCount ?? d.windowCount ?? d.windows ?? '—').toLocaleString()} />
              <KV k="路径" v={<span className="text-xs">{d.path || '—'}</span>} />
              {d.labelDistribution && <KV k="标签分布" v={Object.entries(d.labelDistribution).map(([k, v]) => `${k} ${v}`).join(' · ')} />}
            </div>
            {d.description && <div className="mt-2 text-xs text-dim">{d.description}</div>}
          </div>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="登记数据集（仅元数据）">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api.research.createDataset(form)
              success('已登记')
              setOpen(false)
              void list.reload()
            } catch (err) {
              toastErr(errMsg(err))
            }
          }}
        >
          <Field label="名称"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="版本"><input className="input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
          <Field label="路径"><input className="input" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} /></Field>
          <Field label="数据来源">
            <select className="input" value={form.dataSource} onChange={(e) => setForm({ ...form, dataSource: e.target.value })}>
              <option value="SIMULATED">SIMULATED</option><option value="REAL">REAL</option>
            </select>
          </Field>
          <Field label="描述"><textarea className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary">保存</button></div>
        </form>
      </Modal>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function useModelPicker() {
  const models = useApi(() => api.models.list({ page: 1, pageSize: 50 }), [])
  const items = asList<ModelInfo>(models.data)
  const [modelId, setModelId] = useState<string | null>(null)
  useEffect(() => {
    if (!modelId && items.length) setModelId((items.find((m) => m.production || m.isProduction) || items[0]).modelId)
  }, [items, modelId])
  const picker = (
    <select className="input !w-64 !py-1.5" value={modelId ?? ''} onChange={(e) => setModelId(e.target.value)}>
      {items.length === 0 && <option value="">（无模型）</option>}
      {items.map((m) => (
        <option key={m.modelId} value={m.modelId}>
          {m.version} · {m.framework}{m.production || m.isProduction ? ' · 生产' : ''}
        </option>
      ))}
    </select>
  )
  return { modelId, picker, models, current: items.find((m) => m.modelId === modelId) }
}

function EvaluationTab() {
  const { modelId, picker, models, current } = useModelPicker()
  const { success, error: toastErr } = useToast()
  const ev = useApi(() => (modelId ? api.research.evaluation(modelId) : null), [modelId])
  const [running, setRunning] = useState(false)
  const [folds, setFolds] = useState(5)
  const [smote, setSmote] = useState(true)
  const e = ev.data

  const trigger = async () => {
    if (!modelId) return
    setRunning(true)
    try {
      const r = await api.research.evaluate(modelId, { folds, useSmote: smote })
      if (r && isNum(r.accuracy)) ev.setData(r)
      else await ev.reload()
      success('评估完成')
    } catch (err) {
      toastErr(errMsg(err))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 px-5 py-3">
        <FlaskConical className="h-4 w-4 text-teal" />
        {picker}
        <label className="flex items-center gap-1 text-xs text-dim">
          folds
          <input className="input !w-16 !py-1" type="number" min={2} max={10} value={folds} onChange={(x) => setFolds(Number(x.target.value))} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-dim">
          <input type="checkbox" className="accent-[#a6db50]" checked={smote} onChange={(x) => setSmote(x.target.checked)} /> SMOTE
        </label>
        <button className="btn btn-primary btn-sm" onClick={trigger} disabled={!modelId || running}>
          {running ? <Spinner className="h-3 w-3" /> : <Play className="h-3 w-3" />}触发评估（分层 {folds} 折）
        </button>
        <div className="ml-auto">{e && <DataSourceBadge source={e.dataSource} large />}</div>
      </div>
      {models.error && <ErrorBox error={models.error} onRetry={models.reload} />}
      {ev.error && <ErrorBox error={ev.error} onRetry={ev.reload} />}
      {ev.loading && !e && <Loading />}
      {!ev.loading && !ev.error && modelId && !e && <Empty text="该模型暂无评估结果" hint="点击「触发评估」运行分层五折交叉验证。" className="card" />}
      {e && <EvaluationView e={e} version={current?.version} />}
      <PaperReference />
    </div>
  )
}

function EvaluationView({ e, version }: { e: Evaluation; version?: string }) {
  const cm = e.confusionMatrix || [[0, 0], [0, 0]]
  const [[tn, fp], [fn, tp]] = [cm[0] || [0, 0], cm[1] || [0, 0]]
  const n0 = tn + fp
  const n1 = fn + tp
  const rowN = [n0, n1]
  const heat = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      tooltip: { show: false },
      grid: { left: 110, right: 20, top: 30, bottom: 50 },
      xAxis: { type: 'category', data: ['预测 Non-fatigue', '预测 Fatigue'], position: 'top', axisLabel: { color: C.text }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: 'category', data: ['真实 Fatigue', '真实 Non-fatigue'], axisLabel: { color: C.text }, axisLine: { show: false }, axisTick: { show: false } },
      visualMap: { min: 0, max: 1, show: false, inRange: { color: ['#0f1d20', '#2b6a5f', '#50b9af', '#a6db50'] } },
      series: [
        {
          type: 'heatmap',
          data: [
            [0, 1, n0 ? tn / n0 : 0, tn],
            [1, 1, n0 ? fp / n0 : 0, fp],
            [0, 0, n1 ? fn / n1 : 0, fn],
            [1, 0, n1 ? tp / n1 : 0, tp]
          ],
          encode: { x: 0, y: 1, value: 2 },
          label: {
            show: true,
            color: '#fff',
            fontSize: 14,
            formatter: (p: { value: unknown }) => {
              const v = p.value as number[]
              return `${(v[2] * 100).toFixed(2)}%\n(${v[3]})`
            }
          },
          itemStyle: { borderColor: '#0b1214', borderWidth: 4, borderRadius: 8 }
        }
      ]
    }),
    [tn, fp, fn, tp, n0, n1]
  )
  const foldOption = useMemo<EChartsOption>(() => {
    const fs = e.folds || []
    return base({
      grid: { left: 40, right: 16, top: 30, bottom: 30 },
      legend: { data: ['Accuracy', 'F1'] },
      xAxis: axis(undefined, { type: 'category', data: fs.map((f) => `Fold ${f.fold}`) }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, { type: 'value', min: 0, max: 1 }) as EChartsOption['yAxis'],
      series: [
        { name: 'Accuracy', type: 'bar', data: fs.map((f) => f.accuracy ?? f.score ?? null), itemStyle: { color: C.teal, borderRadius: 4 }, barWidth: 16 },
        { name: 'F1', type: 'bar', data: fs.map((f) => f.f1 ?? null), itemStyle: { color: C.lime, borderRadius: 4 }, barWidth: 16 }
      ]
    })
  }, [e.folds])
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Accuracy" value={pct(e.accuracy, 2)} />
        <Stat label="Precision" value={pct(e.precision, 2)} />
        <Stat label="Recall" value={pct(e.recall, 2)} />
        <Stat label="F1" value={pct(e.f1, 2)} />
        <Stat label="AUC" value={fmt(e.auc, 3)} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="混淆矩阵 Confusion matrix（行归一化）" icon={<Grid3x3 className="h-4 w-4" />} actions={<DataSourceBadge source={e.dataSource} />}>
          <EChart option={heat} height={300} />
          <div className="mt-2 text-[11px] text-dim">{version} · 非疲劳识别率 {rowN[0] ? pct(tn / rowN[0], 2) : '—'} · 疲劳识别率 {rowN[1] ? pct(tp / rowN[1], 2) : '—'}</div>
        </Card>
        <Card title="分折结果 Per-fold" icon={<LineChart className="h-4 w-4" />} actions={<DataSourceBadge source={e.dataSource} />}>
          {e.folds?.length ? <EChart option={foldOption} height={300} /> : <Empty text="无分折数据" />}
        </Card>
      </div>
    </>
  )
}

function PaperReference() {
  return (
    <Card title="论文参考值（InfoMat 2025，非本系统结果）" icon={<FlaskConical className="h-4 w-4" />}>
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="非疲劳识别率 (Fig.5I)" value="81.22%" />
        <Stat label="疲劳识别率 (Fig.5I)" value="95.00%" />
        <Stat label="五折均值 (Table S1)" value="88.73%" />
        <Stat label="F1 均值" value="94.57%" />
      </div>
      <p className="mt-3 text-xs leading-5 text-dim">
        勘误口径：以 Fig.5I 混淆矩阵与 Table S2 为准。当前系统训练使用按论文现象构造的仿真久坐 sEMG，仿真数据上的精度<b className="text-warn">不得</b>表述为论文复现精度。
      </p>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function AblationTab() {
  const { modelId, picker } = useModelPicker()
  const ab = useApi(() => (modelId ? api.research.ablation(modelId) : null), [modelId])
  const combos = useMemo(() => (ab.data as Ablation | undefined)?.combinations || [], [ab.data])
  const parse = (code: string) => {
    const m = code.toUpperCase().match(/A(\d).*B(\d).*C(\d)/)
    return m ? { a: m[1], b: m[2], c: m[3] } : null
  }
  const heat = useMemo<EChartsOption>(() => {
    const rows = ['A1+B1', 'A1+B2', 'A2+B1', 'A2+B2']
    const cols = ['C1', 'C2']
    const data: (number | string | null)[][] = []
    combos.forEach((c) => {
      const p = parse(c.code)
      if (!p) return
      const r = rows.indexOf(`A${p.a}+B${p.b}`)
      const col = cols.indexOf(`C${p.c}`)
      if (r < 0 || col < 0) return
      data.push([col, r, c.available && isNum(c.accuracy) ? c.accuracy : null, c.code])
    })
    return {
      backgroundColor: 'transparent',
      grid: { left: 70, right: 20, top: 20, bottom: 40 },
      xAxis: { type: 'category', data: cols, axisLabel: { color: C.text }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: 'category', data: rows, axisLabel: { color: C.text }, axisLine: { show: false }, axisTick: { show: false } },
      visualMap: { min: 0.5, max: 1, show: false, inRange: { color: ['#132326', '#2b6a5f', '#50b9af', '#a6db50'] } },
      series: [
        {
          type: 'heatmap',
          data,
          label: { show: true, color: '#fff', formatter: (p: { value: unknown }) => { const v = p.value as (number | null)[]; return isNum(v[2]) ? `${(v[2] * 100).toFixed(2)}%` : 'N/A' } },
          itemStyle: { borderColor: '#0b1214', borderWidth: 4, borderRadius: 8 }
        }
      ]
    }
  }, [combos])
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 px-5 py-3">
        <Grid3x3 className="h-4 w-4 text-teal" />
        {picker}
        <span className="text-xs text-dim">A=时域视图 B=频域视图 C=小波视图；1/2 = 两种分支配置 · 论文 Table S2 对照</span>
        <div className="ml-auto"><DataSourceBadge source={(ab.data as Ablation | undefined)?.dataSource} large /></div>
      </div>
      {ab.error && <ErrorBox error={ab.error} onRetry={ab.reload} />}
      {ab.loading && !ab.data && <Loading />}
      {ab.data && combos.length === 0 && <Empty text="暂无消融实验结果" className="card" />}
      {combos.length > 0 && (
        <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
          <Card title="8 种融合组合" icon={<Sigma className="h-4 w-4" />}>
            <table className="table-x">
              <thead><tr><th>组合</th><th className="text-right">真阳性率 TPR (Fatigue)</th><th className="text-right">真阴性率 TNR (Non-fatigue)</th><th className="text-right">Accuracy</th><th>状态</th></tr></thead>
              <tbody>
                {combos.map((c) => {
                  const best = c.code.replace(/\s/g, '').toUpperCase() === 'A2+B2+C2'
                  return (
                    <tr key={c.code} className={best ? 'bg-lime/[0.05]' : ''}>
                      <td className="num text-white">{c.code} {best && <Badge color={C.lime}>论文采用</Badge>}</td>
                      <td className="num text-right">{pct(c.truePositive, 2)}</td>
                      <td className="num text-right">{pct(c.trueNegative, 2)}</td>
                      <td className="num text-right text-white">{pct(c.accuracy, 2)}</td>
                      <td>{c.available ? <Badge color={C.lime}>available</Badge> : <Badge>未训练</Badge>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>
          <Card title="Accuracy 热力图" icon={<Grid3x3 className="h-4 w-4" />}>
            <EChart option={heat} height={320} notMerge />
          </Card>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
const FEATURE_KEYS = ['rms', 'mav', 'wl', 'zc', 'mdf', 'mnf', 'peakCount', 'multiPeakRatio', 'psa5to10', 'rmsLeft', 'rmsRight', 'mdfLeft', 'mdfRight', 'symmetryIndex', 'correlation']

function FeaturesTab() {
  const { sessionId } = useCurrentSession()
  const [sid, setSid] = useState<string | null>(sessionId)
  const [ws, setWs] = useState('')
  const [we, setWe] = useState('')
  const [fx, setFx] = useState('mdf')
  const [fy, setFy] = useState('multiPeakRatio')
  const q = useApi(
    () => (sid ? api.research.features(sid, ws ? Number(ws) * 1000 : undefined, we ? Number(we) * 1000 : undefined) : null),
    [sid, ws, we]
  )
  const rows = useMemo(() => {
    return asList<FeatureRow>(q.data).map((r) => {
      const f = (r.features as FeatureSet | undefined) || (r as unknown as FeatureSet)
      return { start: isNum(r.windowStartMs) ? r.windowStartMs : null, label: (r.label as string) || null, prob: isNum(r.fatigueProbability) ? r.fatigueProbability : null, f }
    })
  }, [q.data])
  const scatter = useMemo<EChartsOption>(() => {
    const grp = (lbl: string) => rows.filter((r) => (lbl === 'OTHER' ? r.label !== 'NORMAL' && r.label !== 'FATIGUE' : r.label === lbl) && isNum(r.f[fx]) && isNum(r.f[fy])).map((r) => [r.f[fx] as number, r.f[fy] as number])
    return base({
      grid: { left: 56, right: 20, top: 30, bottom: 40 },
      tooltip: { trigger: 'item', backgroundColor: 'rgba(11,18,20,0.95)', borderColor: 'rgba(255,255,255,0.1)', textStyle: { color: '#e6eef0' } },
      legend: { data: ['NORMAL', 'FATIGUE', '未标注'] },
      xAxis: axis(fx, { type: 'value', scale: true }) as EChartsOption['xAxis'],
      yAxis: axis(fy, { type: 'value', scale: true }) as EChartsOption['yAxis'],
      series: [
        { name: 'NORMAL', type: 'scatter', data: grp('NORMAL'), symbolSize: 5, itemStyle: { color: C.teal, opacity: 0.7 } },
        { name: 'FATIGUE', type: 'scatter', data: grp('FATIGUE'), symbolSize: 5, itemStyle: { color: C.danger, opacity: 0.7 } },
        { name: '未标注', type: 'scatter', data: grp('OTHER'), symbolSize: 5, itemStyle: { color: C.dim, opacity: 0.6 } }
      ]
    })
  }, [rows, fx, fy])
  const present = FEATURE_KEYS.filter((k) => rows.some((r) => isNum(r.f[k])))
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 px-5 py-3">
        <SessionSelect value={sid} onChange={(id) => setSid(id)} className="w-[240px]" />
        <label className="flex items-center gap-1 text-xs text-dim">windowStart (s)<input className="input !w-24 !py-1" value={ws} onChange={(e) => setWs(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        <label className="flex items-center gap-1 text-xs text-dim">windowEnd (s)<input className="input !w-24 !py-1" value={we} onChange={(e) => setWe(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        <span className="ml-auto num text-xs text-dim">{rows.length} 个窗口</span>
      </div>
      {!sid && <Empty text="选择一个 Session 浏览特征" className="card" />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      {q.loading && !q.data && <Loading />}
      {rows.length > 0 && (
        <>
          <Card
            title="特征散点 Feature distribution"
            icon={<Sigma className="h-4 w-4" />}
            actions={
              <div className="flex items-center gap-2 text-xs text-dim">
                X <select className="input !w-36 !py-1" value={fx} onChange={(e) => setFx(e.target.value)}>{present.map((k) => <option key={k}>{k}</option>)}</select>
                Y <select className="input !w-36 !py-1" value={fy} onChange={(e) => setFy(e.target.value)}>{present.map((k) => <option key={k}>{k}</option>)}</select>
              </div>
            }
          >
            <EChart option={scatter} height={320} />
          </Card>
          <Card title="特征表" icon={<Database className="h-4 w-4" />}>
            <div className="max-h-[420px] overflow-auto">
              <table className="table-x">
                <thead className="sticky top-0 bg-panel">
                  <tr><th>窗口</th><th>标签</th><th>P</th>{present.map((k) => <th key={k} className="text-right">{k}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.slice(0, 500).map((r, i) => (
                    <tr key={i}>
                      <td className="num">{isNum(r.start) ? duration(r.start / 1000) : i}</td>
                      <td>{r.label ? <Badge color={r.label === 'NORMAL' ? C.teal : C.danger}>{r.label}</Badge> : '—'}</td>
                      <td className="num">{pct(r.prob, 0)}</td>
                      {present.map((k) => <td key={k} className="num text-right">{fmt(r.f[k], 3)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      {q.data && rows.length === 0 && <Empty text="该范围内无特征数据" className="card" />}
    </div>
  )
}
