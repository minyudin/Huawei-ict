'use client'
// =============================================================================
// 科研实验 (/research, researcher / admin) — overview, experiments, subjects, datasets, model evaluation
// (stratified k-fold + SMOTE), multi-view fusion ablation (paper Table S2) and a per-session feature browser.
// Text tabs, hairline lists, inline forms, self-drawn SVG charts. Every metric carries its data source.
// =============================================================================
import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import Link from 'next/link'
import { api, asList, asPage, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { DISCLAIMER, dateTime, duration, fmt, isNum, pct } from '@/lib/format'
import type {
  Ablation,
  Dataset,
  Evaluation,
  Experiment,
  ExperimentInput,
  FeatureRow,
  ModelInfo,
  SessionDetail,
  Subject,
  SubjectInput
} from '@/lib/types'
import { confirmDialog, Button, DataSourceText, EmptyState, ErrorState, Field, INPUT_CLS, LoadingState, PageHeading, Pager, Section, SkeletonStats, Spinner, Stat, Stats, TextTabs } from '@/components/workspace/ui'
import { protocolLabel, shortId } from '@/components/workspace/context'
import { C } from '@/components/workspace/palette'

type Tab = 'overview' | 'experiments' | 'subjects' | 'datasets' | 'evaluation' | 'ablation' | 'features'
type Note = { ok: boolean; text: string } | null

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: '概览' },
  { key: 'experiments', label: '实验' },
  { key: 'subjects', label: '受试者' },
  { key: 'datasets', label: '数据集' },
  { key: 'evaluation', label: '模型评估' },
  { key: 'ablation', label: '消融实验' },
  { key: 'features', label: '特征浏览' }
]

const ROW = 'px-3 py-3 transition-colors hover:bg-g-100'
const LIST = 'divide-y divide-rule'
const TH = 'px-3 pb-2.5 text-left text-[12px] font-normal text-ink-3'
const TD = 'px-3 py-3'
const SMALL_INPUT = clsx(INPUT_CLS.replace('w-full ', ''), 'h-8 text-[13px]')

function NoteText({ note }: { note: Note }) {
  if (!note) return null
  return <p className={clsx('mb-4 text-[13px]', note.ok ? 'text-ink-3' : 'text-err')}>{note.text}</p>
}

function FormActions({ busy, onCancel, label = '保存' }: { busy?: boolean; onCancel: () => void; label?: string }) {
  return (
    <div className="mt-6 flex items-center gap-3 md:col-span-2">
      <Button type="submit" disabled={busy}>
        {busy && <Spinner className="h-3.5 w-3.5" />}
        {label}
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        取消
      </Button>
    </div>
  )
}

function RowAction({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx('text-[13px] transition-colors', danger ? 'text-ink-3 hover:text-err' : 'text-ink-3 hover:text-ink')}
    >
      {children}
    </button>
  )
}

/** Wraps an async mutation with inline success / error text. */
function useMutation(onOk?: () => void) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<Note>(null)
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    setNote(null)
    try {
      await fn()
      setNote({ ok: true, text: ok })
      onOk?.()
      return true
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, note, run }
}

export default function ResearchPage() {
  const { hasRole, user } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')
  if (user && !hasRole('RESEARCHER', 'ADMIN')) {
    return (
      <div className="space-y-14">
        <PageHeading title="科研实验" />
        <EmptyState title="科研实验仅对科研人员和管理员开放" hint="请使用 researcher 或 admin 账号登录。" />
      </div>
    )
  }
  return (
    <div>
      <PageHeading
        title="科研实验"
        subtitle="受试者、实验、数据集、模型评估（分层五折 + SMOTE）与多视图融合消融实验（对照论文 Table S2）。所有精度指标都标注数据来源。"
      />
      <TextTabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'overview' && <OverviewTab />}
      {tab === 'experiments' && <ExperimentsTab />}
      {tab === 'subjects' && <SubjectsTab />}
      {tab === 'datasets' && <DatasetsTab />}
      {tab === 'evaluation' && <EvaluationTab />}
      {tab === 'ablation' && <AblationTab />}
      {tab === 'features' && <FeaturesTab />}
      <p className="mt-14 text-[12px] text-ink-3">{DISCLAIMER}</p>
    </div>
  )
}

// ---------------------------------------------------------------- 概览
const OVERVIEW_LABEL: Record<string, string> = {
  subjectCount: '受试者',
  sessionCount: '会话',
  windowCount: '分析窗口',
  experimentCount: '实验',
  datasetCount: '数据集',
  modelCount: '模型',
  subjects: '受试者',
  experiments: '实验',
  sessions: '会话',
  finishedSessions: '已完成会话',
  analysisWindows: '分析窗口',
  lowConfidenceWindows: '低置信窗口',
  models: '模型',
  datasets: '数据集'
}
const LABEL_TONE: Record<string, string> = { NORMAL: 'bg-teal', FATIGUE: 'bg-risk' }

function LabelBars({ dist }: { dist: Record<string, number> }) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0) || 1
  return (
    <ul className="space-y-3">
      {Object.entries(dist).map(([k, v]) => (
        <li key={k} className="grid grid-cols-[96px_1fr_120px] items-center gap-4 text-[13px]">
          <span className="text-ink-2">{k}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-g-200">
            <span className={clsx('block h-full rounded-full', LABEL_TONE[k] ?? 'bg-teal-400')} style={{ width: `${(v / total) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-ink-3">
            {v.toLocaleString()} · {pct(v / total, 1)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function OverviewTab() {
  const ov = useApi(() => api.research.overview(), [])
  const o = ov.data
  if (ov.error && !o) return <ErrorState message={ov.error.message} onRetry={ov.reload} />
  if (ov.loading && !o) return <SkeletonStats />
  if (!o) return null
  const numeric = Object.entries(o).filter(([, v]) => isNum(v)) as [string, number][]
  const dist = (o.labelDistribution || {}) as Record<string, number>
  return (
    <div className="space-y-14">
      <div className="space-y-4">
        <DataSourceText source={o.dataSource as string | undefined} />
        <Stats cols={3}>
          {numeric.map(([k, v]) => (
            <Stat key={k} label={OVERVIEW_LABEL[k] || k} value={v.toLocaleString()} />
          ))}
        </Stats>
      </div>
      <Section title="标签分布">{Object.keys(dist).length ? <LabelBars dist={dist} /> : <EmptyState title="暂无标签统计" hint="会话窗口有了疲劳阶段标签后，这里显示各阶段的样本数。" />}</Section>
    </div>
  )
}

// ---------------------------------------------------------------- 实验
const EMPTY_EXP: ExperimentInput = { name: '', protocol: 'PROLONGED_SITTING', description: '', datasetVersion: 'dataset-v1' }

function ExperimentDetail({ id }: { id: string }) {
  const d = useApi(() => api.research.experiment(id), [id])
  if (d.error) return <ErrorState message={d.error.message} onRetry={d.reload} />
  if (!d.data) return <Spinner className="h-3.5 w-3.5 text-ink-3" />
  const x = d.data
  const ev = x.evaluation || x.evaluations?.[0]
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-[13px] md:grid-cols-4">
      {[
        ['受试者', x.subjects?.length ?? x.subjectCount ?? 0],
        ['会话', x.sessions?.length ?? x.sessionCount ?? 0],
        ['模型', x.models?.map((m) => m.version).join('、') || '—'],
        ['数据集', x.datasetVersion || '—']
      ].map(([k, v]) => (
        <div key={String(k)}>
          <dt className="text-[12px] text-ink-3">{k}</dt>
          <dd className="mt-0.5 tabular-nums text-ink-2">{v}</dd>
        </div>
      ))}
      {ev && (
        <div className="col-span-2 flex flex-wrap items-baseline gap-x-6 gap-y-1 md:col-span-4">
          <span className="text-[12px] text-ink-3">评估摘要</span>
          <span className="tabular-nums">Acc {pct(ev.accuracy)}</span>
          <span className="tabular-nums">F1 {pct(ev.f1)}</span>
          <span className="tabular-nums">AUC {fmt(ev.auc, 3)}</span>
          <DataSourceText source={ev.dataSource} />
        </div>
      )}
    </dl>
  )
}

function ExperimentsTab() {
  const [page, setPage] = useState(1)
  const list = useApi(() => api.research.experiments({ page, pageSize: 15 }), [page])
  const p = asPage<Experiment>(list.data)
  const [edit, setEdit] = useState<{ id: string | null; form: ExperimentInput } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const m = useMutation(() => void list.reload())
  const set = (k: keyof ExperimentInput, v: string) => edit && setEdit({ ...edit, form: { ...edit.form, [k]: v } })

  return (
    <Section
      title="实验"
      meta={list.data ? `${p.total ?? p.records.length} 个` : undefined}
      actions={!edit && p.records.length > 0 && <Button size="sm" onClick={() => setEdit({ id: null, form: EMPTY_EXP })}>新建实验</Button>}
    >
      {edit && (
        <form
          className="mb-8 grid gap-x-6 gap-y-5 border-y border-rule py-6 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await m.run(
              () => (edit.id ? api.research.updateExperiment(edit.id, edit.form) : api.research.createExperiment(edit.form)),
              edit.id ? '实验已更新。' : '实验已创建。'
            )
            if (ok) setEdit(null)
          }}
        >
          <Field label="名称">
            <input className={INPUT_CLS} required value={edit.form.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="协议">
            <input className={INPUT_CLS} value={edit.form.protocol} onChange={(e) => set('protocol', e.target.value)} />
          </Field>
          <Field label="数据集版本">
            <input className={INPUT_CLS} value={edit.form.datasetVersion} onChange={(e) => set('datasetVersion', e.target.value)} />
          </Field>
          <Field label="描述" className="md:col-span-2">
            <textarea className={clsx(INPUT_CLS, 'h-auto min-h-[80px] py-2')} value={edit.form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <FormActions busy={m.busy} onCancel={() => setEdit(null)} />
        </form>
      )}
      <NoteText note={m.note} />
      {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState />}
      {list.data && p.records.length === 0 && <EmptyState art="data" title="还没有实验" hint="实验用来归组受试者和会话，方便按实验条件对比结果。" action={<Button onClick={() => setEdit({ id: null, form: EMPTY_EXP })}>新建实验</Button>} />}
      {p.records.length > 0 && (
        <ul className={LIST}>
          {p.records.map((x) => (
            <li key={x.experimentId} className={ROW}>
              <div className="flex items-start gap-6">
                <button type="button" onClick={() => setOpenId(openId === x.experimentId ? null : x.experimentId)} className="min-w-0 flex-1 text-left">
                  <span className="block text-[14px] text-ink">{x.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-3">
                    {[protocolLabel(x.protocol), x.datasetVersion, dateTime(x.createdAt), x.description].filter(Boolean).join(' · ')}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-4 pt-0.5">
                  <RowAction onClick={() => setEdit({ id: x.experimentId, form: { name: x.name, protocol: x.protocol, description: x.description || '', datasetVersion: x.datasetVersion || '' } })}>
                    编辑
                  </RowAction>
                  <RowAction
                    danger
                    onClick={() => {
                      void confirmDialog({ title: `删除实验「${x.name}」？`, body: '删除后无法恢复。', confirmText: '删除', danger: true }).then((ok) => {
                        if (ok) void m.run(() => api.research.deleteExperiment(x.experimentId), '已删除。')
                      })
                    }}
                  >
                    删除
                  </RowAction>
                </div>
              </div>
              {openId === x.experimentId && (
                <div className="mt-4">
                  <ExperimentDetail id={x.experimentId} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={p.pages} onChange={setPage} />
    </Section>
  )
}

// ---------------------------------------------------------------- 受试者
const EMPTY_SUBJ: SubjectInput = { subjectCode: '', gender: 'MALE', age: 22, heightCm: 175, weightKg: 65, groupName: 'healthy', remarks: '' }
const GENDER: Record<string, string> = { MALE: '男', FEMALE: '女', OTHER: '其他' }

function SubjectsTab() {
  const [page, setPage] = useState(1)
  const [group, setGroup] = useState('')
  const list = useApi(() => api.subjects.list({ page, pageSize: 15, groupName: group || undefined }), [page, group])
  const p = asPage<Subject>(list.data)
  const [edit, setEdit] = useState<{ id: string | null; form: SubjectInput } | null>(null)
  const m = useMutation(() => void list.reload())
  const set = (k: keyof SubjectInput, v: string | number | undefined) => edit && setEdit({ ...edit, form: { ...edit.form, [k]: v } })
  const num = (v: string) => (v === '' ? undefined : Number(v))

  return (
    <Section
      title="受试者"
      meta={list.data ? `${p.total ?? p.records.length} 人` : undefined}
      actions={
        <div className="flex items-center gap-3">
          <input
            className={clsx(SMALL_INPUT, 'w-40')}
            placeholder="按分组筛选"
            value={group}
            onChange={(e) => {
              setPage(1)
              setGroup(e.target.value)
            }}
          />
          {!edit && (
            <Button size="sm" onClick={() => setEdit({ id: null, form: EMPTY_SUBJ })}>
              新增
            </Button>
          )}
        </div>
      }
    >
      {edit && (
        <form
          className="mb-8 grid gap-x-6 gap-y-5 border-y border-rule py-6 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await m.run(() => (edit.id ? api.subjects.update(edit.id, edit.form) : api.subjects.create(edit.form)), '已保存。')
            if (ok) setEdit(null)
          }}
        >
          <Field label="编号">
            <input className={INPUT_CLS} required value={edit.form.subjectCode} onChange={(e) => set('subjectCode', e.target.value)} />
          </Field>
          <Field label="性别">
            <select className={INPUT_CLS} value={edit.form.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="MALE">男</option>
              <option value="FEMALE">女</option>
              <option value="OTHER">其他</option>
            </select>
          </Field>
          <Field label="年龄">
            <input className={INPUT_CLS} type="number" value={edit.form.age ?? ''} onChange={(e) => set('age', num(e.target.value))} />
          </Field>
          <Field label="分组">
            <input className={INPUT_CLS} value={edit.form.groupName ?? ''} onChange={(e) => set('groupName', e.target.value)} />
          </Field>
          <Field label="身高（cm）">
            <input className={INPUT_CLS} type="number" value={edit.form.heightCm ?? ''} onChange={(e) => set('heightCm', num(e.target.value))} />
          </Field>
          <Field label="体重（kg）">
            <input className={INPUT_CLS} type="number" value={edit.form.weightKg ?? ''} onChange={(e) => set('weightKg', num(e.target.value))} />
          </Field>
          <Field label="备注" className="md:col-span-2">
            <textarea className={clsx(INPUT_CLS, 'h-auto min-h-[72px] py-2')} value={edit.form.remarks ?? ''} onChange={(e) => set('remarks', e.target.value)} />
          </Field>
          <FormActions busy={m.busy} onCancel={() => setEdit(null)} />
        </form>
      )}
      <NoteText note={m.note} />
      {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState />}
      {list.data && p.records.length === 0 && <EmptyState art="session" title="还没有受试者" hint="新增受试者后，开始监测时可以把会话关联到受试者，科研页按人汇总。" />}
      {p.records.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead className="border-b border-rule">
              <tr>
                {['编号', '性别 / 年龄', '身高 / 体重', '分组', '会话', '累计时长', '平均风险', '高风险占比', '最近会话', ''].map((h, i) => (
                  <th key={i} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {p.records.map((s) => (
                <tr key={s.subjectId} className="transition-colors hover:bg-g-100">
                  <td className={clsx(TD, 'tabular-nums text-ink')} title={s.remarks || undefined}>{s.subjectCode}</td>
                  <td className={clsx(TD, 'whitespace-nowrap text-ink-2')}>{GENDER[s.gender ?? ''] ?? s.gender ?? '—'} · {s.age ?? '—'}</td>
                  <td className={clsx(TD, 'whitespace-nowrap tabular-nums text-ink-2')}>{s.heightCm ?? '—'} cm · {s.weightKg ?? '—'} kg</td>
                  <td className={clsx(TD, 'text-ink-2')}>{s.groupName || '—'}</td>
                  <td className={clsx(TD, 'tabular-nums text-ink')}>{s.sessionCount ?? 0}</td>
                  <td className={clsx(TD, 'whitespace-nowrap tabular-nums text-ink-2')}>{s.totalDurationSeconds ? duration(s.totalDurationSeconds) : '—'}</td>
                  <td className={clsx(TD, 'tabular-nums text-ink-2')}>{isNum(s.meanRiskScore) ? fmt(s.meanRiskScore, 1) : '—'}</td>
                  <td className={clsx(TD, 'tabular-nums', (s.highRiskRatio ?? 0) >= 0.3 ? 'text-risk-ink' : 'text-ink-2')}>{isNum(s.highRiskRatio) ? pct(s.highRiskRatio) : '—'}</td>
                  <td className={clsx(TD, 'whitespace-nowrap text-[13px]')}>
                    {s.lastSessionId ? (
                      <Link href={`/s/${s.lastSessionId}/report`} className="tabular-nums text-teal hover:underline">
                        {dateTime(s.lastSessionAt ?? undefined).slice(5, 16)}
                      </Link>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                  <td className={clsx(TD, 'whitespace-nowrap text-right')}>
                    <span className="inline-flex gap-4">
                      <RowAction
                        onClick={() =>
                          setEdit({
                            id: s.subjectId,
                            form: { subjectCode: s.subjectCode, gender: s.gender, age: s.age, heightCm: s.heightCm, weightKg: s.weightKg, groupName: s.groupName, remarks: s.remarks }
                          })
                        }
                      >
                        编辑
                      </RowAction>
                      <RowAction
                        danger
                        onClick={() => {
                          void confirmDialog({ title: `删除受试者 ${s.subjectCode}？`, body: '删除后无法恢复。', confirmText: '删除', danger: true }).then((ok) => {
                            if (ok) void m.run(() => api.subjects.remove(s.subjectId), '已删除。')
                          })
                        }}
                      >
                        删除
                      </RowAction>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} pages={p.pages} onChange={setPage} />
    </Section>
  )
}

// ---------------------------------------------------------------- 数据集
const EMPTY_DS = { name: '', version: 'dataset-v1', path: 'data/processed/dataset-v1', dataSource: 'SIMULATED', description: '' }

function DatasetsTab() {
  const list = useApi(() => api.research.datasets(), [])
  const items = asList<Dataset>(list.data)
  const [form, setForm] = useState<typeof EMPTY_DS | null>(null)
  const m = useMutation(() => void list.reload())
  return (
    <Section
      title="数据集"
      meta="只登记元数据"
      actions={!form && items.length > 0 && <Button size="sm" onClick={() => setForm(EMPTY_DS)}>登记数据集</Button>}
    >
      {form && (
        <form
          className="mb-8 grid gap-x-6 gap-y-5 border-y border-rule py-6 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await m.run(() => api.research.createDataset(form as Partial<Dataset>), '已登记。')
            if (ok) setForm(null)
          }}
        >
          <Field label="名称">
            <input className={INPUT_CLS} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="版本">
            <input className={INPUT_CLS} value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </Field>
          <Field label="路径">
            <input className={INPUT_CLS} value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} />
          </Field>
          <Field label="数据来源">
            <select className={INPUT_CLS} value={form.dataSource} onChange={(e) => setForm({ ...form, dataSource: e.target.value })}>
              <option value="SIMULATED">仿真数据</option>
              <option value="REAL">真实受试者数据</option>
            </select>
          </Field>
          <Field label="描述" className="md:col-span-2">
            <textarea className={clsx(INPUT_CLS, 'h-auto min-h-[72px] py-2')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <FormActions busy={m.busy} onCancel={() => setForm(null)} />
        </form>
      )}
      <NoteText note={m.note} />
      {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState />}
      {list.data && items.length === 0 && <EmptyState art="data" title="还没有数据集" hint="这里只登记元数据（来源、采样率、许可），原始文件不上传。" action={<Button onClick={() => setForm(EMPTY_DS)}>登记数据集</Button>} />}
      {items.length > 0 && (
        <ul className={LIST}>
          {items.map((d) => (
            <li key={d.datasetId} className={ROW}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[14px] text-ink">{d.name || d.version || d.datasetVersion}</span>
                <span className="text-[12px] tabular-nums text-ink-3">{d.version || d.datasetVersion}</span>
                <DataSourceText source={d.dataSource} />
              </div>
              <p className="mt-1 text-[12px] tabular-nums text-ink-3">
                {[
                  `样本 ${(d.sampleCount ?? d.windowCount ?? d.windows ?? '—').toLocaleString()}`,
                  d.labelDistribution && Object.entries(d.labelDistribution).map(([k, v]) => `${k} ${v}`).join(' / '),
                  d.path,
                  dateTime(d.createdAt)
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {d.description && <p className="mt-1 text-[13px] text-ink-3">{d.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

// ---------------------------------------------------------------- 模型选择
function useModelPicker() {
  const models = useApi(() => api.models.list({ page: 1, pageSize: 50 }), [])
  const items = asList<ModelInfo>(models.data)
  const [modelId, setModelId] = useState<string | null>(null)
  useEffect(() => {
    if (!modelId && items.length) setModelId((items.find((m) => m.production || m.isProduction) || items[0]).modelId)
  }, [items, modelId])
  const picker = (
    <select aria-label="模型" className={clsx(SMALL_INPUT, 'w-64')} value={modelId ?? ''} onChange={(e) => setModelId(e.target.value)}>
      {items.length === 0 && <option value="">（无模型）</option>}
      {items.map((m) => (
        <option key={m.modelId} value={m.modelId}>
          {m.version} · {m.framework}
          {m.production || m.isProduction ? ' · 生产' : ''}
        </option>
      ))}
    </select>
  )
  return { modelId, picker, models, current: items.find((m) => m.modelId === modelId) }
}

// ---------------------------------------------------------------- 模型评估
function EvaluationTab() {
  const { modelId, picker, models, current } = useModelPicker()
  const ev = useApi(() => (modelId ? api.research.evaluation(modelId) : null), [modelId])
  const [folds, setFolds] = useState(5)
  const [smote, setSmote] = useState(true)
  const [running, setRunning] = useState(false)
  const [note, setNote] = useState<Note>(null)
  const e = ev.data

  const trigger = async () => {
    if (!modelId) return
    setRunning(true)
    setNote(null)
    try {
      const r = await api.research.evaluate(modelId, { folds, useSmote: smote })
      if (r && isNum(r.accuracy)) ev.setData(r)
      else await ev.reload()
      setNote({ ok: true, text: '评估完成。' })
    } catch (x) {
      setNote({ ok: false, text: errMsg(x) })
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-center gap-4">
        {picker}
        <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink-3">
          折数
          <input className={clsx(SMALL_INPUT, 'w-16 tabular-nums')} type="number" min={2} max={10} value={folds} onChange={(x) => setFolds(Number(x.target.value))} />
        </label>
        <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink-3">
          <input type="checkbox" className="h-3.5 w-3.5 accent-teal" checked={smote} onChange={(x) => setSmote(x.target.checked)} />
          SMOTE
        </label>
        <Button size="sm" onClick={trigger} disabled={!modelId || running}>
          {running && <Spinner className="h-3.5 w-3.5" />}运行分层 {folds} 折评估
        </Button>
        {e && (
          <span className="ml-auto">
            <DataSourceText source={e.dataSource} />
          </span>
        )}
      </div>
      {note && <NoteText note={note} />}
      {models.error && <ErrorState message={models.error.message} onRetry={models.reload} />}
      {ev.error && !e && <ErrorState message={ev.error.message} onRetry={ev.reload} />}
      {ev.loading && !e && <LoadingState />}
      {!ev.loading && !ev.error && modelId && !e && <EmptyState title="该模型暂无评估结果" hint="运行分层交叉验证后，结果会显示在这里。" />}
      {e && <EvaluationView e={e} version={current?.version} />}
      <PaperReference />
    </div>
  )
}

function ConfusionMatrix({ cm }: { cm: number[][] }) {
  const [[tn, fp], [fn, tp]] = [cm[0] || [0, 0], cm[1] || [0, 0]]
  const n0 = tn + fp
  const n1 = fn + tp
  const cells = [
    { r: 0, c: 0, v: n0 ? tn / n0 : 0, n: tn },
    { r: 0, c: 1, v: n0 ? fp / n0 : 0, n: fp },
    { r: 1, c: 0, v: n1 ? fn / n1 : 0, n: fn },
    { r: 1, c: 1, v: n1 ? tp / n1 : 0, n: tp }
  ]
  const S = 120
  return (
    <svg viewBox={`0 0 ${110 + S * 2} ${40 + S * 2}`} className="w-full max-w-[380px]" role="img" aria-label="混淆矩阵">
      {['预测 非疲劳', '预测 疲劳'].map((t, i) => (
        <text key={t} x={110 + S * i + S / 2} y="24" fontSize="11" textAnchor="middle" fill={C.ink} fillOpacity="0.5">
          {t}
        </text>
      ))}
      {['真实 非疲劳', '真实 疲劳'].map((t, i) => (
        <text key={t} x="100" y={40 + S * i + S / 2 + 4} fontSize="11" textAnchor="end" fill={C.ink} fillOpacity="0.5">
          {t}
        </text>
      ))}
      {cells.map((x) => (
        <g key={`${x.r}${x.c}`}>
          <rect x={110 + S * x.c + 2} y={40 + S * x.r + 2} width={S - 4} height={S - 4} rx="6" fill={C.teal} fillOpacity={0.08 + x.v * 0.8} />
          <text x={110 + S * x.c + S / 2} y={40 + S * x.r + S / 2} fontSize="15" textAnchor="middle" fill={x.v > 0.55 ? C.white : C.ink}>
            {(x.v * 100).toFixed(2)}%
          </text>
          <text x={110 + S * x.c + S / 2} y={40 + S * x.r + S / 2 + 18} fontSize="11" textAnchor="middle" fill={x.v > 0.55 ? C.white : C.ink} fillOpacity="0.7">
            {x.n}
          </text>
        </g>
      ))}
    </svg>
  )
}

function FoldBars({ folds }: { folds: Evaluation['folds'] }) {
  const W = 420
  const H = 220
  const pad = { l: 30, r: 8, t: 10, b: 26 }
  const gw = (W - pad.l - pad.r) / folds.length
  const y = (v: number) => pad.t + (1 - v) * (H - pad.t - pad.b)
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="分折结果">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={C.g200} />
            <text x={pad.l - 6} y={y(t) + 4} fontSize="10" textAnchor="end" fill={C.ink} fillOpacity="0.4">
              {t}
            </text>
          </g>
        ))}
        {folds.map((f, i) => {
          const a = f.accuracy ?? f.score
          const cx = pad.l + i * gw + gw / 2
          return (
            <g key={f.fold}>
              {isNum(a) && <rect x={cx - 13} y={y(a)} width="12" height={y(0) - y(a)} rx="2" fill={C.teal} />}
              {isNum(f.f1) && <rect x={cx + 1} y={y(f.f1)} width="12" height={y(0) - y(f.f1)} rx="2" fill={C.teal700} />}
              <text x={cx} y={H - 8} fontSize="10" textAnchor="middle" fill={C.ink} fillOpacity="0.5">
                第 {f.fold} 折
              </text>
            </g>
          )
        })}
      </svg>
      <p className="mt-2 flex gap-5 text-[12px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-teal" />
          Accuracy
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-teal-700" />
          F1
        </span>
      </p>
    </div>
  )
}

function EvaluationView({ e, version }: { e: Evaluation; version?: string }) {
  const cm = e.confusionMatrix || [
    [0, 0],
    [0, 0]
  ]
  const [[tn, fp], [fn, tp]] = [cm[0] || [0, 0], cm[1] || [0, 0]]
  return (
    <>
      <Stats cols={5}>
        <Stat label="Accuracy" value={pct(e.accuracy, 2)} />
        <Stat label="Precision" value={pct(e.precision, 2)} />
        <Stat label="Recall" value={pct(e.recall, 2)} />
        <Stat label="F1" value={pct(e.f1, 2)} />
        <Stat label="AUC" value={fmt(e.auc, 3)} />
      </Stats>
      <div className="grid gap-14 xl:grid-cols-2">
        <Section title="混淆矩阵" meta="按行归一化">
          <ConfusionMatrix cm={cm} />
          <p className="mt-3 text-[12px] text-ink-3">
            {version} · 非疲劳识别率 {tn + fp ? pct(tn / (tn + fp), 2) : '—'} · 疲劳识别率 {fn + tp ? pct(tp / (fn + tp), 2) : '—'}
          </p>
        </Section>
        <Section title="分折结果">{e.folds?.length ? <FoldBars folds={e.folds} /> : <EmptyState title="无分折数据" />}</Section>
      </div>
    </>
  )
}

function PaperReference() {
  return (
    <Section title="论文参考值" meta="InfoMat 2025，非本系统结果">
      <Stats cols={4}>
        <Stat label="非疲劳识别率（Fig.5I）" value="81.22%" />
        <Stat label="疲劳识别率（Fig.5I）" value="95.00%" />
        <Stat label="五折均值（Table S1）" value="88.73%" />
        <Stat label="F1 均值" value="94.57%" />
      </Stats>
      <p className="mt-6 text-[12px] leading-relaxed text-ink-3">
        以 Fig.5I 混淆矩阵与 Table S2 为准。当前系统使用按论文现象构造的仿真久坐 sEMG 训练，仿真数据上的精度
        <span className="font-medium text-ink">不能</span>表述为论文复现精度。
      </p>
    </Section>
  )
}

// ---------------------------------------------------------------- 消融实验
const AB_ROWS = ['A1+B1', 'A1+B2', 'A2+B1', 'A2+B2']
const AB_COLS = ['C1', 'C2']

function AblationGrid({ combos }: { combos: Ablation['combinations'] }) {
  const byCode = new Map(combos.map((c) => [c.code.replace(/\s/g, '').toUpperCase(), c]))
  return (
    <div className="grid grid-cols-[64px_1fr_1fr] gap-1.5 text-[13px]">
      <span />
      {AB_COLS.map((c) => (
        <span key={c} className="pb-1 text-center text-[12px] text-ink-3">
          {c}
        </span>
      ))}
      {AB_ROWS.map((r) => (
        <div key={r} className="contents">
          <span className="self-center text-[12px] text-ink-3">{r}</span>
          {AB_COLS.map((c) => {
            const x = byCode.get(`${r}+${c}`)
            const v = x?.available && isNum(x.accuracy) ? x.accuracy : null
            const t = v === null ? 0 : Math.max(0, Math.min(1, (v - 0.5) / 0.5))
            return (
              <span
                key={c}
                className={clsx('flex h-14 items-center justify-center rounded-md tabular-nums', t > 0.6 ? 'text-white' : 'text-ink-2')}
                style={{ background: v === null ? C.g100 : `rgba(80,185,175,${0.1 + t * 0.85})` }}
              >
                {v === null ? '未训练' : pct(v, 2)}
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function AblationTab() {
  const { modelId, picker } = useModelPicker()
  const ab = useApi(() => (modelId ? api.research.ablation(modelId) : null), [modelId])
  const data = ab.data as Ablation | undefined
  const combos = useMemo(() => data?.combinations || [], [data])
  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-center gap-4">
        {picker}
        <span className="text-[12px] text-ink-3">A 时域视图 · B 频域视图 · C 小波视图；1 / 2 为两种分支配置，对照论文 Table S2</span>
        {data && (
          <span className="ml-auto">
            <DataSourceText source={data.dataSource} />
          </span>
        )}
      </div>
      {ab.error && !data && <ErrorState message={ab.error.message} onRetry={ab.reload} />}
      {ab.loading && !data && <LoadingState />}
      {data && combos.length === 0 && <EmptyState art="data" title="暂无消融实验结果" hint="运行消融实验后，三个视图 8 种组合的准确率会显示在这里。" />}
      {combos.length > 0 && (
        <div className="grid gap-14 xl:grid-cols-[1fr_300px]">
          <Section title="8 种融合组合">
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="border-b border-rule">
                  <tr>
                    <th className={TH}>组合</th>
                    <th className={clsx(TH, 'text-right')}>疲劳识别率 TPR</th>
                    <th className={clsx(TH, 'text-right')}>非疲劳识别率 TNR</th>
                    <th className={clsx(TH, 'text-right')}>Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {combos.map((c) => {
                    const best = c.code.replace(/\s/g, '').toUpperCase() === 'A2+B2+C2'
                    return (
                      <tr key={c.code} className="transition-colors hover:bg-g-100">
                        <td className={clsx(TD, 'tabular-nums text-ink')}>
                          {c.code}
                          {best && <span className="ml-2 text-[12px] text-teal">论文采用</span>}
                          {!c.available && <span className="ml-2 text-[12px] text-ink-3">未训练</span>}
                        </td>
                        <td className={clsx(TD, 'text-right tabular-nums text-ink-2')}>{pct(c.truePositive, 2)}</td>
                        <td className={clsx(TD, 'text-right tabular-nums text-ink-2')}>{pct(c.trueNegative, 2)}</td>
                        <td className={clsx(TD, 'text-right tabular-nums text-ink')}>{pct(c.accuracy, 2)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Section>
          <Section title="Accuracy 分布">
            <AblationGrid combos={combos} />
          </Section>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- 特征浏览
const FEATURE_KEYS = ['rms', 'mav', 'wl', 'zc', 'mdf', 'mnf', 'peakCount', 'multiPeakRatio', 'psa5to10', 'rmsLeft', 'rmsRight', 'mdfLeft', 'mdfRight', 'symmetryIndex', 'correlation']
type FRow = { start: number | null; label: string | null; prob: number | null; f: Record<string, unknown> }
const DOT_FILL: Record<string, string> = { NORMAL: C.teal, FATIGUE: C.risk }

function Scatter({ rows, fx, fy }: { rows: FRow[]; fx: string; fy: string }) {
  const pts = rows.filter((r) => isNum(r.f[fx]) && isNum(r.f[fy])).map((r) => ({ x: r.f[fx] as number, y: r.f[fy] as number, label: r.label }))
  const W = 760
  const H = 300
  const pad = { l: 52, r: 12, t: 12, b: 34 }
  if (!pts.length) return <EmptyState title="所选特征没有数据" />
  const ext = (a: number[]) => {
    const lo = Math.min(...a)
    const hi = Math.max(...a)
    const d = hi - lo || Math.abs(hi) || 1
    return [lo - d * 0.05, hi + d * 0.05]
  }
  const [x0, x1] = ext(pts.map((p) => p.x))
  const [y0, y1] = ext(pts.map((p) => p.y))
  const sx = (v: number) => pad.l + ((v - x0) / (x1 - x0)) * (W - pad.l - pad.r)
  const sy = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b)
  const ticks = (a: number, b: number) => [0, 0.5, 1].map((t) => a + (b - a) * t)
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="特征散点">
        {ticks(y0, y1).map((v) => (
          <g key={`y${v}`}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={C.g200} />
            <text x={pad.l - 6} y={sy(v) + 4} fontSize="10" textAnchor="end" fill={C.ink} fillOpacity="0.4">
              {fmt(v, 2)}
            </text>
          </g>
        ))}
        {ticks(x0, x1).map((v) => (
          <text key={`x${v}`} x={sx(v)} y={H - 16} fontSize="10" textAnchor="middle" fill={C.ink} fillOpacity="0.4">
            {fmt(v, 2)}
          </text>
        ))}
        <text x={W - pad.r} y={H - 2} fontSize="11" textAnchor="end" fill={C.ink} fillOpacity="0.55">
          {fx}
        </text>
        <text x={pad.l} y={pad.t - 2} fontSize="11" fill={C.ink} fillOpacity="0.55">
          {fy}
        </text>
        {pts.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r="2.6" fill={DOT_FILL[p.label ?? ''] ?? C.ink} fillOpacity={p.label && DOT_FILL[p.label] ? 0.7 : 0.25} />
        ))}
      </svg>
      <p className="mt-2 flex gap-5 text-[12px] text-ink-3">
        {[
          ['NORMAL', 'bg-teal'],
          ['FATIGUE', 'bg-risk'],
          ['未标注', 'bg-ink/25']
        ].map(([l, c]) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className={clsx('h-1.5 w-1.5 rounded-full', c)} />
            {l}
          </span>
        ))}
      </p>
    </div>
  )
}

function FeaturesTab() {
  const { user } = useAuth()
  const { sessionId } = useCurrentSession()
  const [sid, setSid] = useState<string | null>(sessionId)
  const [ws, setWs] = useState('')
  const [we, setWe] = useState('')
  const [fx, setFx] = useState('mdf')
  const [fy, setFy] = useState('multiPeakRatio')
  const sessions = useApi(() => api.sessions.list({ page: 1, pageSize: 50, userId: user?.role === 'USER' ? user.userId : undefined }), [user?.userId])
  const sessionList = asList<SessionDetail>(sessions.data)
  const q = useApi(() => (sid ? api.research.features(sid, ws ? Number(ws) * 1000 : undefined, we ? Number(we) * 1000 : undefined) : null), [sid, ws, we])
  const rows = useMemo<FRow[]>(
    () =>
      asList<FeatureRow>(q.data).map((r) => ({
        start: isNum(r.windowStartMs) ? r.windowStartMs : null,
        label: (r.label as string) || null,
        prob: isNum(r.fatigueProbability) ? r.fatigueProbability : null,
        f: (r.features as Record<string, unknown> | undefined) || (r as Record<string, unknown>)
      })),
    [q.data]
  )
  const present = FEATURE_KEYS.filter((k) => rows.some((r) => isNum(r.f[k])))

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-center gap-4">
        <select aria-label="会话" className={clsx(SMALL_INPUT, 'w-64')} value={sid ?? ''} onChange={(e) => setSid(e.target.value || null)}>
          <option value="">选择会话</option>
          {sid && !sessionList.some((s) => String(s.sessionId) === sid) && <option value={sid}>会话 {shortId(sid)}</option>}
          {sessionList.map((s) => (
            <option key={s.sessionId} value={String(s.sessionId)}>
              {shortId(s.sessionId)} · {protocolLabel(s.protocol)} · {dateTime(s.startTime)}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink-3">
          起点（秒）
          <input className={clsx(SMALL_INPUT, 'w-20 tabular-nums')} value={ws} onChange={(e) => setWs(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink-3">
          终点（秒）
          <input className={clsx(SMALL_INPUT, 'w-20 tabular-nums')} value={we} onChange={(e) => setWe(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <span className="ml-auto text-[12px] tabular-nums text-ink-3">{rows.length} 个窗口</span>
      </div>
      {!sid && <EmptyState art="session" title="选择一个会话浏览特征" hint="在上方选择会话，按窗口查看提取出的时域、频域特征。" />}
      {q.error && !q.data && <ErrorState message={q.error.message} onRetry={q.reload} />}
      {q.loading && !q.data && <LoadingState />}
      {q.data && rows.length === 0 && <EmptyState title="该范围内没有特征数据" hint="换一个时间范围，或选择一次已结束的会话。" />}
      {rows.length > 0 && (
        <>
          <Section
            title="特征散点"
            actions={
              <div className="flex items-center gap-2 text-[12px] text-ink-3">
                X
                <select aria-label="X 轴特征" className={clsx(SMALL_INPUT, 'w-36')} value={fx} onChange={(e) => setFx(e.target.value)}>
                  {present.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                Y
                <select aria-label="Y 轴特征" className={clsx(SMALL_INPUT, 'w-36')} value={fy} onChange={(e) => setFy(e.target.value)}>
                  {present.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </div>
            }
          >
            <Scatter rows={rows} fx={fx} fy={fy} />
          </Section>
          <Section title="特征表" meta={rows.length > 500 ? '显示前 500 个窗口' : undefined}>
            <div className="max-h-[440px] overflow-auto">
              <table className="w-full whitespace-nowrap text-[13px]">
                <thead className="sticky top-0 border-b border-rule bg-g-50">
                  <tr>
                    <th className={TH}>窗口</th>
                    <th className={TH}>标签</th>
                    <th className={TH}>疲劳概率</th>
                    {present.map((k) => (
                      <th key={k} className={clsx(TH, 'text-right')}>
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {rows.slice(0, 500).map((r, i) => (
                    <tr key={i} className="transition-colors hover:bg-g-100">
                      <td className={clsx(TD, 'tabular-nums text-ink-2')}>{isNum(r.start) ? duration(r.start / 1000) : i}</td>
                      <td className={TD}>
                        {r.label ? (
                          <span className={clsx('inline-flex items-center gap-1.5', r.label === 'FATIGUE' ? 'text-risk-ink' : 'text-teal')}>
                            <span className={clsx('h-1.5 w-1.5 rounded-full', r.label === 'FATIGUE' ? 'bg-risk' : 'bg-teal')} />
                            {r.label}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={clsx(TD, 'tabular-nums text-ink-2')}>{pct(r.prob, 0)}</td>
                      {present.map((k) => (
                        <td key={k} className={clsx(TD, 'text-right tabular-nums text-ink-2')}>
                          {fmt(r.f[k] as number | undefined, 3)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </div>
  )
}
