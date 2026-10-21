'use client'
// =============================================================================
// 设备 (/devices) — the EMG patches / collectors. No cards.
//   a status filter, a hairline list (live status / bind / unbind appear on hover), an inline register form,
//   and the one-time deviceSecret shown right after registering.
// =============================================================================
import { useState } from 'react'
import clsx from 'clsx'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { dateTime } from '@/lib/format'
import type { Device, DeviceRealtimeStatus, DeviceRegisterRequest, DeviceRegisterResult, DeviceStatus } from '@/lib/types'
import { confirmDialog, Button, EmptyState, ErrorState, Field, INPUT_CLS as INPUT, LoadingState, PageHeading, Section, SkeletonList, Spinner, Stat, Stats, TextTabs } from '@/components/workspace/ui'
import { shortId } from '@/components/workspace/context'

const EMPTY: DeviceRegisterRequest = {
  deviceCode: 'MYO-',
  name: 'MyoGuard Prototype',
  deviceType: 'EMG_PATCH',
  firmwareVersion: '0.1.0',
  channelCount: 12,
  defaultSamplingRate: 1000
}

const FILTERS: { key: DeviceStatus | ''; label: string }[] = [
  { key: '', label: '全部' },
  { key: 'ONLINE', label: '在线' },
  { key: 'BUSY', label: '采集中' },
  { key: 'OFFLINE', label: '离线' },
  { key: 'ERROR', label: '异常' }
]

const DEVICE_STATUS: Record<DeviceStatus, { label: string; cls: string; live?: boolean }> = {
  ONLINE: { label: '在线', cls: 'text-teal', live: true },
  BUSY: { label: '采集中', cls: 'text-teal-700', live: true },
  OFFLINE: { label: '离线', cls: 'text-ink-3' },
  ERROR: { label: '异常', cls: 'text-err' }
}

function DeviceStatusText({ status }: { status?: DeviceStatus | null }) {
  if (!status) return <span className="text-ink-3">—</span>
  const s = DEVICE_STATUS[status] ?? { label: status, cls: 'text-ink-3' }
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[13px]', s.cls)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full bg-current', s.live && 'animate-pulse-dot')} />
      {s.label}
    </span>
  )
}

function RegisterForm({ onDone, onCancel }: { onDone: (r: DeviceRegisterResult) => void; onCancel: () => void }) {
  const [form, setForm] = useState<DeviceRegisterRequest>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof DeviceRegisterRequest>(k: K, v: DeviceRegisterRequest[K]) => setForm((f) => ({ ...f, [k]: v }))

  return (
    <Section title="注册设备" meta="注册后会返回一次性的设备密钥">
      <form
        className="grid gap-x-6 gap-y-5 md:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setErr(null)
          try {
            onDone(await api.devices.register(form))
          } catch (e2) {
            setErr(errMsg(e2))
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="设备编码">
          <input className={INPUT} required value={form.deviceCode} onChange={(e) => set('deviceCode', e.target.value)} />
        </Field>
        <Field label="名称">
          <input className={INPUT} required value={form.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="类型">
          <input className={INPUT} value={form.deviceType} onChange={(e) => set('deviceType', e.target.value)} />
        </Field>
        <Field label="固件版本">
          <input className={INPUT} value={form.firmwareVersion} onChange={(e) => set('firmwareVersion', e.target.value)} />
        </Field>
        <Field label="通道数">
          <input className={clsx(INPUT, 'tabular-nums')} type="number" min={1} max={12} value={form.channelCount} onChange={(e) => set('channelCount', Number(e.target.value))} />
        </Field>
        <Field label="默认采样率（Hz）">
          <input
            className={clsx(INPUT, 'tabular-nums')}
            type="number"
            min={500}
            max={4000}
            value={form.defaultSamplingRate}
            onChange={(e) => set('defaultSamplingRate', Number(e.target.value))}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy && <Spinner className="h-3.5 w-3.5" />}注册
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            取消
          </Button>
          {err && <span className="text-[13px] text-err">{err}</span>}
        </div>
      </form>
    </Section>
  )
}

function SecretNote({ result, onClose }: { result: DeviceRegisterResult; onClose: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <Section title="设备已注册，请立即保存密钥" meta={`${result.deviceCode} · ${shortId(result.deviceId)}`}>
      <p className="max-w-[600px] text-[13px] leading-relaxed text-ink-3">
        设备心跳和数据上传都使用请求头 <code className="text-ink-2">X-Device-Secret</code>。密钥只显示这一次，系统只保存它的哈希值，关闭后无法再次查看。
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-g-100 px-3 py-2 text-[13px] tabular-nums text-ink">{result.deviceSecret}</code>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(result.deviceSecret)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? '已复制' : '复制'}
        </Button>
        <Button size="sm" onClick={onClose}>
          我已保存
        </Button>
      </div>
      {copied === false && <p className="mt-2 text-[12px] text-err">复制失败，请手动选择复制。</p>}
    </Section>
  )
}

function LiveStatusLine({ st }: { st: DeviceRealtimeStatus | 'loading' | string }) {
  if (st === 'loading') return <Spinner className="h-3 w-3 text-teal" />
  if (typeof st === 'string') return <span className="text-err">{st}</span>
  return (
    <span className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
      <span>
        实时 <DeviceStatusText status={st.status} />
      </span>
      <span>电量 <span className="text-ink">{typeof st.battery === 'number' ? `${Math.round(st.battery)}%` : '—'}</span></span>
      <span>信号 <span className="text-ink">{typeof st.signal === 'number' ? st.signal : '—'}</span></span>
      {st.transport && (
        <span>接入 <span className="text-ink">{st.transport === 'IOTDA' ? '华为云 IoTDA' : 'HTTP 直连'}</span></span>
      )}
      <span>当前会话 <span className="text-ink">{st.currentSessionId ? shortId(st.currentSessionId) : '无'}</span></span>
      <span>最后心跳 <span className="text-ink">{dateTime(st.lastSeen)}</span></span>
    </span>
  )
}

export default function DevicesPage() {
  const { user } = useAuth()
  const [status, setStatus] = useState<DeviceStatus | ''>('')
  const list = useApi(() => api.devices.list({ page: 1, pageSize: 50, status: status || undefined }), [status], { interval: 15000, keepPrevious: true })
  const all = useApi(() => api.devices.list({ page: 1, pageSize: 50 }), [], { interval: 15000, keepPrevious: true })
  const devices = asList<Device>(list.data)
  const everything = asList<Device>(all.data)
  const [registering, setRegistering] = useState(false)
  const [secret, setSecret] = useState<DeviceRegisterResult | null>(null)
  const [statusMap, setStatusMap] = useState<Record<string, DeviceRealtimeStatus | 'loading' | string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [actionErr, setActionErr] = useState<string | null>(null)

  const privileged = user?.role === 'RESEARCHER' || user?.role === 'ADMIN'
  const [view, setView] = useState<'mine' | 'all'>('mine')
  const boundOf = (d: Device) => d.boundUserId ?? d.userId
  const isMine = (d: Device) => !!user && String(boundOf(d)) === String(user.userId)
  const shown = view === 'all' ? devices : devices.filter(isMine)
  const bindable = view === 'mine' ? everything.filter((d) => !boundOf(d)) : []
  const mineCount = everything.filter((d) => user && String(boundOf(d)) === String(user.userId)).length
  const onlineCount = everything.filter((d) => d.status === 'ONLINE' || d.status === 'BUSY').length

  const reload = () => {
    void list.reload()
    void all.reload()
  }

  const loadStatus = async (id: string) => {
    setStatusMap((m) => ({ ...m, [id]: 'loading' }))
    try {
      const s = await api.devices.status(id)
      setStatusMap((m) => ({ ...m, [id]: s }))
    } catch (e) {
      setStatusMap((m) => ({ ...m, [id]: errMsg(e) }))
    }
  }

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setActionErr(null)
    try {
      await fn()
      reload()
    } catch (e) {
      setActionErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const renderItem = (d: Device) => {
              const id = String(d.deviceId)
              const bound = boundOf(d)
              const mine = !!bound && !!user && String(bound) === String(user.userId)
              const st = statusMap[id]
              return (
                <li key={id} className="group px-3 py-4 transition-colors hover:bg-g-100">
                  <div className="grid gap-x-6 gap-y-2 md:grid-cols-[1fr_88px_150px_150px] md:items-center">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] text-ink">
                        {d.name || d.deviceCode}
                        <span className="ml-2 text-[13px] tabular-nums text-ink-3">{d.deviceCode}</span>
                      </p>
                      <p className="mt-1 text-[12px] tabular-nums text-ink-3">
                        {d.channelCount ?? '—'} 通道 · {d.defaultSamplingRate ?? '—'} Hz · 固件 {d.firmwareVersion || '—'}
                        {d.deviceType ? ` · ${d.deviceType}` : ''}
                      </p>
                    </div>
                    <DeviceStatusText status={d.status} />
                    <div className="text-[12px] leading-relaxed text-ink-3">
                      <p className={clsx(mine ? 'text-ink-2' : bound ? 'tabular-nums' : '')}>{mine ? '已绑定到我' : bound ? `绑定用户 ${shortId(bound)}` : '未绑定'}</p>
                      <p className="tabular-nums">最后在线 {dateTime(d.lastSeen).slice(5, 16) || '—'}</p>
                    </div>
                    <div className="flex items-center gap-4 text-[13px] md:justify-end md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-within:opacity-100">
                      <button type="button" onClick={() => void loadStatus(id)} className="text-ink-3 transition-colors hover:text-ink">
                        实时状态
                      </button>
                      {!bound && user && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() => act(`b-${id}`, () => api.devices.bind(id, user.userId))}
                          className="text-teal transition-colors hover:text-teal-600 disabled:opacity-50"
                        >
                          {busy === `b-${id}` ? <Spinner className="h-3 w-3" /> : '绑定到我'}
                        </button>
                      )}
                      {bound && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() => {
                            void confirmDialog({ title: `解绑设备 ${d.deviceCode}？`, body: '解绑后，其他账号可以绑定这台设备。', confirmText: '解绑', danger: true }).then((ok) => {
                              if (ok) void act(`u-${id}`, () => api.devices.unbind(id))
                            })
                          }}
                          className="text-ink-3 transition-colors hover:text-err disabled:opacity-50"
                        >
                          {busy === `u-${id}` ? <Spinner className="h-3 w-3" /> : '解绑'}
                        </button>
                      )}
                    </div>
                  </div>
                  {st && (
                    <div className="mt-3 flex items-center justify-between gap-4 text-[12px] text-ink-3">
                      <LiveStatusLine st={st} />
                      <button
                        type="button"
                        onClick={() =>
                          setStatusMap((m) => {
                            const next = { ...m }
                            delete next[id]
                            return next
                          })
                        }
                        className="shrink-0 text-ink-3 transition-colors hover:text-ink"
                      >
                        收起
                      </button>
                    </div>
                  )}
                </li>
              )
  }

  return (
    <div className="space-y-14">
      <PageHeading
        title="设备"
        subtitle="柔性 sEMG 贴片与采集端。绑定到你名下的设备，可以在“开始监测”时直接使用。"
        actions={
          privileged &&
          view === 'all' &&
          !registering &&
          !secret && (
            <Button onClick={() => setRegistering(true)}>注册设备</Button>
          )
        }
      />

      {registering && (
        <RegisterForm
          onCancel={() => setRegistering(false)}
          onDone={(r) => {
            setRegistering(false)
            setSecret(r)
            reload()
          }}
        />
      )}
      {secret && <SecretNote result={secret} onClose={() => setSecret(null)} />}

      {privileged && (
        <TextTabs
          tabs={[
            { key: 'mine', label: '我的设备' },
            { key: 'all', label: '全部设备（管理）' }
          ]}
          value={view}
          onChange={setView}
        />
      )}

      {all.data &&
        (view === 'all' ? (
          <Stats cols={3}>
            <Stat label="全部设备" value={everything.length} unit="台" />
            <Stat label="在线" value={onlineCount} unit="台" tone={onlineCount ? 'live' : 'default'} />
            <Stat label="绑定到我" value={mineCount} unit="台" />
          </Stats>
        ) : (
          <Stats cols={3}>
            <Stat label="我的设备" value={mineCount} unit="台" />
            <Stat label="在线" value={everything.filter((d) => isMine(d) && (d.status === 'ONLINE' || d.status === 'BUSY')).length} unit="台" />
            <Stat label="可绑定" value={bindable.length} unit="台" />
          </Stats>
        ))}

      <Section title="柔性电极贴片" meta="FES · 论文实物">
        <figure className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_260px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- static paper figure crop */}
          <img src="/paper/fes-patch-forearm.webp" alt="FES 柔性电极贴片贴附在前臂上的实物照片" className="w-full rounded-[14px] border border-rule bg-white" />
          <figcaption>
            <ul className="divide-y divide-rule text-[13px]">
              {[
                ['电极', '12 个单极电极，两排各 6 个'],
                ['结构', '岛桥式网格，蛇形互连可拉伸'],
                ['界面', '原位凝胶水凝胶层，贴合皮肤'],
                ['佩戴', '腰部 L4–L5，脊柱两侧各 6 通道']
              ].map(([k, v]) => (
                <li key={k} className="grid grid-cols-[48px_1fr] gap-3 py-2.5">
                  <span className="text-ink-3">{k}</span>
                  <span className="text-ink">{v}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-3">图源：InfoMat 2025 论文 Fig.3(G)，贴片贴附于前臂的实物照片。电极规格按论文 Fig.S19 的腰部 12 电极贴片，本系统中贴片佩戴于腰部。</p>
          </figcaption>
        </figure>
      </Section>

      <Section
        title={view === 'all' ? '设备列表' : '我的设备'}
        meta={list.data ? `${shown.length} 台` : undefined}
        actions={
          <div className="flex gap-5 text-[13px]">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatus(f.key)}
                className={clsx('relative pb-1 transition-colors', status === f.key ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink')}
              >
                {f.label}
                {status === f.key && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-ink" />}
              </button>
            ))}
          </div>
        }
      >
        {actionErr && <ErrorState message={actionErr} />}
        {list.error && !list.data && <ErrorState message={list.error.message} onRetry={list.reload} />}
        {list.loading && !list.data && <SkeletonList rows={3} />}
        {list.data && shown.length === 0 && (
          <EmptyState
            art="device"
            title={status ? '没有这个状态的设备' : view === 'all' ? '还没有设备' : '还没有绑定设备'}
            hint={status ? undefined : view === 'all' ? '注册一台设备，之后可以绑定给用户。' : bindable.length ? '在下面选一台绑定到你名下，之后就能一键开始监测。' : '请联系管理员登记设备。'}
          />
        )}
        {shown.length > 0 && (
          <ul className="divide-y divide-rule">
            {shown.map(renderItem)}
          </ul>
        )}
      </Section>

      {bindable.length > 0 && (
        <Section title="可以绑定的设备" meta="已登记、还没有绑定给任何人">
          <ul className="divide-y divide-rule">{bindable.map(renderItem)}</ul>
        </Section>
      )}
    </div>
  )
}
