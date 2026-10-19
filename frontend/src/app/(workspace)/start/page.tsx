'use client'
// =============================================================================
// 开始监测 (/start) — one session, three sources:
//   连接设备  a Wi-Fi patch pushes heartbeat + 12-channel chunks straight to the gateway (sourceType DEVICE)
//   上传 CSV  a recorded file is imported and analysed window by window (FILE_IMPORT)
//   仿真      the built-in virtual device (SIMULATION)
// =============================================================================
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { api, API_BASE, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { PATCH_CHANNELS } from '@/lib/channels'
import { dateTime } from '@/lib/format'
import type { ChannelType, Device, Subject } from '@/lib/types'
import { Button, ButtonLink, EmptyState, ErrorState, Field, INPUT_CLS, LoadingState, PageHeading, Section, SkeletonList, Spinner, TextTabs } from '@/components/workspace/ui'
import { QUICK_STEPS, shortId, useWorkspace } from '@/components/workspace/context'

type Mode = 'device' | 'csv' | 'sim'
const TABS: { key: Mode; label: string }[] = [
  { key: 'device', label: '连接设备' },
  { key: 'csv', label: '上传 CSV' },
  { key: 'sim', label: '仿真' }
]

const LR: ChannelType[] = ['LEFT', 'RIGHT'] as ChannelType[]

function apiOrigin() {
  if (typeof window === 'undefined') return API_BASE
  return API_BASE.startsWith('/') ? `${window.location.origin}${API_BASE}` : API_BASE
}

function Dot({ online, inUse }: { online: boolean; inUse?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[13px]', inUse ? 'text-[#B08A2E]' : online ? 'text-teal' : 'text-ink/45')}>
      <span className={clsx('h-1.5 w-1.5 rounded-full bg-current', online && !inUse && 'animate-pulse-dot')} />
      {inUse ? `使用中 · 会话 ${inUse}` : online ? '在线' : '离线'}
    </span>
  )
}

function Steps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="mt-4 space-y-1.5 text-[13px]">
      {steps.map((s, i) => (
        <li key={s} className={clsx('flex items-center gap-2', i < at ? 'text-ink/45' : i === at ? 'text-ink' : 'text-ink/30')}>
          {i === at ? <Spinner className="h-3 w-3 text-teal" /> : <span className={clsx('h-1.5 w-1.5 rounded-full', i < at ? 'bg-teal' : 'bg-ink/15')} />}
          {s}
        </li>
      ))}
    </ol>
  )
}

const DURATIONS: { v: number | null; label: string }[] = [
  { v: 1800, label: '30 分钟' },
  { v: 3600, label: '1 小时' },
  { v: 7200, label: '2 小时' },
  { v: null, label: '不限' }
]

function DurationPicker({ value, onChange, disabled, hint }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean; hint: string }) {
  return (
    <div className="mt-5">
      <p className="mb-2 text-[12px] text-ink/50">监测时长</p>
      <div role="radiogroup" aria-label="监测时长" className="inline-flex rounded-full border border-rule bg-white/60 p-0.5 text-[13px]">
        {DURATIONS.map((d) => (
          <button
            key={String(d.v)}
            type="button"
            role="radio"
            aria-checked={value === d.v}
            disabled={disabled}
            onClick={() => onChange(d.v)}
            className={clsx('rounded-full px-3.5 py-1.5 transition-colors', value === d.v ? 'bg-teal text-white' : 'text-ink/55 hover:text-ink')}
          >
            {d.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-ink/45">{hint}</p>
    </div>
  )
}

function SubjectPicker({ value, onChange, disabled }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean }) {
  const { user } = useAuth()
  const privileged = user?.role === 'RESEARCHER' || user?.role === 'ADMIN'
  const list = useApi(() => (privileged ? api.subjects.list({ page: 1, pageSize: 200 }) : null), [privileged])
  if (!privileged) return null
  const subjects = asList<Subject>(list.data)
  return (
    <div className="mt-5 max-w-sm">
      <Field label="受试者（科研）">
        <select className={INPUT_CLS} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">不关联受试者</option>
          {subjects.map((s) => (
            <option key={s.subjectId} value={s.subjectId}>
              {s.subjectCode}
              {s.groupName ? ` · ${s.groupName}` : ''}
            </option>
          ))}
        </select>
      </Field>
      <p className="mt-2 text-[12px] leading-relaxed text-ink/45">
        {list.data && !subjects.length ? '还没有受试者，可以在「科研实验 → 受试者」里新增。' : '关联后，这次会话会计入该受试者和所属实验的统计。'}
      </p>
    </div>
  )
}

function DeviceMode() {
  const router = useRouter()
  const { user } = useAuth()
  const { setSessionId } = useCurrentSession()
  const { bumpSessions } = useWorkspace()
  const list = useApi(() => api.devices.list({ page: 1, pageSize: 50 }), [], { interval: 5000, keepPrevious: true })
  const devices = asList<Device>(list.data)
  const [picked, setPicked] = useState<string | null>(null)
  const [planned, setPlanned] = useState<number | null>(null)
  const [subject, setSubject] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const free = devices.filter((d) => d.status !== 'BUSY')
  const device = free.find((d) => d.deviceId === picked) ?? free.find((d) => d.status === 'ONLINE') ?? free[0]
  const online = device?.status === 'ONLINE'

  const start = async () => {
    if (!user || !device) return
    setBusy(true)
    setErr(null)
    try {
      const created = await api.sessions.create({
        userId: user.userId,
        subjectId: subject,
        deviceId: device.deviceId,
        protocol: 'PROLONGED_SITTING',
        samplingRate: device.defaultSamplingRate ?? 1000,
        channels: PATCH_CHANNELS,
        sourceType: 'DEVICE',
        remarks: `工作台 · 设备 ${device.deviceCode}`,
        plannedDurationSeconds: planned
      })
      await api.sessions.start(created.sessionId)
      setSessionId(created.sessionId)
      bumpSessions()
      router.push(`/s/${created.sessionId}`)
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  if (list.error && !list.data) return <ErrorState message={list.error.message} onRetry={list.reload} />
  if (!list.data) return <SkeletonList rows={2} title />
  if (!devices.length)
    return <EmptyState title="还没有设备" hint="先在「设备」中注册贴片，保存好一次性设备密钥，再写入固件。" action={<ButtonLink href="/devices">去注册设备</ButtonLink>} />

  return (
    <div className="space-y-12">
      <Section title="选择设备" meta="每 5 秒刷新在线状态">
        <ul className="divide-y divide-rule border-y border-rule">
          {devices.map((d) => {
            const inUse = d.status === 'BUSY'
            const on = d.status === 'ONLINE' || inUse
            const sel = d.deviceId === device?.deviceId
            return (
              <li key={d.deviceId}>
                <button
                  type="button"
                  onClick={() => setPicked(d.deviceId)}
                  disabled={inUse}
                  aria-pressed={sel}
                  className={clsx(
                    'flex w-full items-center gap-4 px-3 py-3.5 text-left transition-colors',
                    inUse ? 'cursor-not-allowed opacity-55' : sel ? 'bg-[#F0EEE7]' : 'hover:bg-[#F5F3EE]'
                  )}
                >
                  <span className={clsx('h-3.5 w-3.5 shrink-0 rounded-full border', sel ? 'border-[4px] border-teal' : 'border-ink/25')} />
                  <span className="min-w-0 flex-1">
                    <span className="text-[14px] text-ink">{d.name || d.deviceCode}</span>
                    <span className="ml-2 text-[12px] text-ink/40">{d.deviceCode}</span>
                    <span className="mt-0.5 block text-[12px] text-ink/45">
                      {d.channelCount ?? 12} 通道 · {d.defaultSamplingRate ?? 1000} Hz{d.lastSeen ? ` · 最近心跳 ${dateTime(d.lastSeen)}` : ''}
                    </span>
                  </span>
                  <Dot online={on} inUse={inUse ? shortId(d.currentSessionId) : undefined} />
                </button>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="开始采集">
        <p className="text-[14px] leading-relaxed text-ink/65">
          {!device
            ? '所有设备都在使用中。请先结束对应的会话，或者换一台设备。'
            : online
            ? '设备在线。开始后贴片的下一次心跳会拿到本次会话编号，随后自动上传 12 通道数据，实时页面会出现波形。'
            : '设备当前离线。打开贴片电源并连上 Wi-Fi 后会自动上线；也可以先开始，设备上线后会自动接入这次会话。'}
        </p>
        <DurationPicker value={planned} onChange={setPlanned} disabled={busy} hint="到时间自动结束并生成报告；选「不限」时需要手动结束。" />
        <SubjectPicker value={subject} onChange={setSubject} disabled={busy} />
        <div className="mt-5 flex items-center gap-3">
          <Button onClick={() => void start()} disabled={busy || !device}>
            {busy && <Spinner className="h-3.5 w-3.5" />}
            {busy ? '正在创建会话…' : '开始监测'}
          </Button>
          {err && <span className="text-[13px] text-[#9E4A44]">{err}</span>}
        </div>
      </Section>

      {device && (
        <details data-reveal className="group">
          <summary className="flex cursor-pointer list-none items-baseline gap-3 text-[13px] text-ink/45 transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
            <span className="inline-block transition-transform group-open:rotate-90">›</span>
            <span>开发者信息</span>
            <span className="text-[12px] text-ink/35">写入贴片（ESP32）固件的参数，普通使用不需要</span>
          </summary>
          <dl className="mt-4 grid grid-cols-[84px_minmax(0,1fr)] gap-x-4 gap-y-2.5 pl-5 text-[13px] sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-x-6 [&_dd]:break-words">
            <dt className="text-ink/45">API 地址</dt>
            <dd className="break-all tabular-nums text-ink">{apiOrigin()}</dd>
            <dt className="text-ink/45">设备 ID</dt>
            <dd className="break-all tabular-nums text-ink">{device.deviceId}</dd>
            <dt className="text-ink/45">设备密钥</dt>
            <dd className="text-ink/65">注册时显示一次（请求头 X-Device-Secret）</dd>
            <dt className="text-ink/45">心跳</dt>
            <dd className="text-ink/65">每 5 s POST /devices/{device.deviceId}/heartbeat，返回 currentSessionId</dd>
            <dt className="text-ink/45">数据</dt>
            <dd className="text-ink/65">每 250 ms POST /emg/chunks，CH1–CH12 各 250 点，单位 mV</dd>
            <dt className="text-ink/45">源码</dt>
            <dd className="text-ink/65">仓库 firmware/esp32-wifi</dd>
          </dl>
        </details>
      )}
    </div>
  )
}

const CSV_STEPS = ['读取表头', '创建会话', '上传文件', '逐窗口分析']

function CsvMode() {
  const router = useRouter()
  const { user } = useAuth()
  const { setSessionId } = useCurrentSession()
  const { bumpSessions } = useWorkspace()
  const [file, setFile] = useState<File | null>(null)
  const [fs, setFs] = useState(1000)
  const [step, setStep] = useState(-1)
  const [err, setErr] = useState<string | null>(null)

  const detect = async (f: File): Promise<ChannelType[]> => {
    const head = (await f.slice(0, 4096).text()).split(/\r?\n/)[0].split(/[,;\t]/).map((h) => h.trim().replace(/^"|"$/g, '').toUpperCase())
    if (PATCH_CHANNELS.every((c) => head.includes(c))) return PATCH_CHANNELS
    if (head.includes('LEFT') && head.includes('RIGHT')) return LR
    throw new Error('表头需要包含 CH1…CH12（12 通道贴片）或 LEFT,RIGHT（双通道）')
  }

  const run = async () => {
    if (!user || !file) return
    setErr(null)
    try {
      setStep(0)
      const channels = await detect(file)
      setStep(1)
      const created = await api.sessions.create({
        userId: user.userId,
        subjectId: null,
        deviceId: null,
        protocol: 'PROLONGED_SITTING',
        samplingRate: fs,
        channels,
        sourceType: 'FILE_IMPORT',
        remarks: `工作台 · 导入 ${file.name}`
      })
      setStep(2)
      await api.sessions.importEmg(created.sessionId, file, fs)
      setStep(3)
      for (let i = 0; i < 90; i++) {
        const s = await api.sessions.get(created.sessionId)
        if (s.analysisStatus && s.analysisStatus !== 'RUNNING') break
        await new Promise((r) => setTimeout(r, 1000))
      }
      setSessionId(created.sessionId)
      bumpSessions()
      router.push(`/s/${created.sessionId}/analysis`)
    } catch (e) {
      setErr(errMsg(e))
      setStep(-1)
    }
  }

  const busy = step >= 0
  return (
    <div className="space-y-12">
      <Section title="选择文件" meta={<a href="/samples/myoguard-12ch-sample.csv" download className="text-teal hover:text-[#3E9E96]">下载示例 CSV（12 通道 · 20 s）</a>}>
        <label
          className={clsx(
            'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-6 py-10 text-center transition-colors',
            file ? 'border-teal/60 bg-[#F3FAF8]' : 'border-[#DEDAD0] hover:border-ink/30'
          )}
        >
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className="text-[14px] text-ink">{file ? file.name : '点击选择 CSV 文件'}</span>
          <span className="text-[12px] text-ink/45">{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : '第一行是通道名，之后每行一个采样点'}</span>
        </label>
        <ul className="mt-4 space-y-1 text-[13px] leading-relaxed text-ink/55">
          <li>· 列名：CH1…CH12（CH1–CH6 左侧竖脊肌，CH7–CH12 右侧），或 LEFT,RIGHT</li>
          <li>· 单位 mV，逗号 / 分号 / Tab 分隔，至少 2 秒数据</li>
          <li>· 导入后按 2 s 窗口逐段推理，生成疲劳、风险与信号质量分析</li>
        </ul>
      </Section>

      <Section title="导入">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="采样率（Hz）" className="w-40">
            <input type="number" min={500} max={4000} step={1} value={fs} disabled={busy} onChange={(e) => setFs(Number(e.target.value) || 1000)} className={INPUT_CLS} />
          </Field>
          <Button onClick={() => void run()} disabled={!file || busy || fs < 500 || fs > 4000}>
            {busy && <Spinner className="h-3.5 w-3.5" />}
            {busy ? `${CSV_STEPS[step]}…` : '导入并分析'}
          </Button>
        </div>
        {busy && <Steps steps={CSV_STEPS} at={step} />}
        {err && <p className="mt-3 text-[13px] text-[#9E4A44]">{err}</p>}
      </Section>
    </div>
  )
}

function SimMode() {
  const { startQuick, quickStep, quickError } = useWorkspace()
  const busy = quickStep >= 0
  const [planned, setPlanned] = useState<number | null>(3600)
  const [subject, setSubject] = useState<string | null>(null)
  return (
    <Section title="仿真监测" meta="12 通道 · 久坐协议 · 20 倍速">
      <p className="text-[14px] leading-relaxed text-ink/65">没有贴片时，用内置虚拟设备生成久坐疲劳信号，数据走与真实设备相同的入口，用于演示和联调。</p>
      <DurationPicker value={planned} onChange={setPlanned} disabled={busy} hint="按仿真时间计，20 倍速下 1 小时约 3 分钟跑完，到时间自动结束并生成报告。" />
      <SubjectPicker value={subject} onChange={setSubject} disabled={busy} />
      <div className="mt-5 flex items-center gap-3">
        <Button onClick={() => void startQuick({ plannedDurationSeconds: planned, subjectId: subject })} disabled={busy}>
          {busy && <Spinner className="h-3.5 w-3.5" />}
          {busy ? `${QUICK_STEPS[quickStep]}…` : '开始仿真'}
        </Button>
        {quickError && <span className="text-[13px] text-[#9E4A44]">{quickError}</span>}
      </div>
    </Section>
  )
}

export default function StartPage() {
  const [mode, setMode] = useState<Mode>('device')
  return (
    <div className="space-y-10">
      <PageHeading title="开始监测" subtitle="连接 Wi-Fi 贴片实时采集，或上传已录制的 CSV 文件测量。" />
      <TextTabs tabs={TABS} value={mode} onChange={setMode} />
      {mode === 'device' && <DeviceMode />}
      {mode === 'csv' && <CsvMode />}
      {mode === 'sim' && <SimMode />}
    </div>
  )
}
