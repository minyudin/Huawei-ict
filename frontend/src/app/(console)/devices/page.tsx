'use client'
import { useState } from 'react'
import { Battery, Copy, Cpu, KeyRound, Link2, Plus, RefreshCw, Unlink } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Card, Dot, Empty, ErrorBox, Field, KV, Loading, Modal, PageHeader, Spinner } from '@/components/ui'
import { STATUS_COLOR, dateTime } from '@/lib/format'
import type { Device, DeviceRealtimeStatus, DeviceRegisterRequest, DeviceRegisterResult } from '@/lib/types'

const EMPTY: DeviceRegisterRequest = {
  deviceCode: 'MYO-',
  name: 'MyoGuard Prototype',
  deviceType: 'EMG_PATCH',
  firmwareVersion: '0.1.0',
  channelCount: 12, // FES patch: 12 electrodes
  defaultSamplingRate: 1000
}

export default function DevicesPage() {
  const { user } = useAuth()
  const { success, error: toastErr } = useToast()
  const [status, setStatus] = useState('')
  const list = useApi(() => api.devices.list({ page: 1, pageSize: 50, status: status || undefined }), [status], { interval: 15000, keepPrevious: true })
  const devices = asList<Device>(list.data)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<DeviceRegisterRequest>(EMPTY)
  const [secret, setSecret] = useState<DeviceRegisterResult | null>(null)
  const [statusMap, setStatusMap] = useState<Record<string, DeviceRealtimeStatus | 'loading' | string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const loadStatus = async (id: string) => {
    setStatusMap((m) => ({ ...m, [id]: 'loading' }))
    try {
      const s = await api.devices.status(id)
      setStatusMap((m) => ({ ...m, [id]: s }))
    } catch (e) {
      setStatusMap((m) => ({ ...m, [id]: errMsg(e) }))
    }
  }

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      success(ok)
      void list.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        code="DEVICE CENTER"
        title="设备管理"
        subtitle="柔性 sEMG 贴片 / 采集端。注册时返回的 deviceSecret 仅显示一次，设备心跳与数据上传使用请求头 X-Device-Secret。"
        actions={
          <>
            <select className="input !w-36 !py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">全部状态</option>
              <option value="ONLINE">ONLINE</option>
              <option value="OFFLINE">OFFLINE</option>
              <option value="BUSY">BUSY</option>
              <option value="ERROR">ERROR</option>
            </select>
            <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setOpen(true) }}>
              <Plus className="h-4 w-4" />注册设备
            </button>
          </>
        }
      />
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && devices.length === 0 && <Empty text="暂无设备" hint="注册一台设备后即可在总览页一键开始仿真监测。" className="card" />}
      <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {devices.map((d) => {
          const st = statusMap[d.deviceId]
          const bound = d.boundUserId ?? d.userId
          const mine = bound && user && bound === user.userId
          return (
            <Card
              key={d.deviceId}
              title={<span className="normal-case tracking-normal text-white">{d.name || d.deviceCode}</span>}
              icon={<Cpu className="h-4 w-4 text-teal" />}
              actions={
                <Badge color={STATUS_COLOR[d.status] || '#7d8b90'}>
                  <Dot color={STATUS_COLOR[d.status] || '#7d8b90'} pulse={d.status === 'ONLINE'} />
                  {d.status}
                </Badge>
              }
            >
              <KV k="设备编码" v={<span className="num">{d.deviceCode}</span>} />
              <KV k="设备 ID" v={<span className="num text-xs">{d.deviceId}</span>} />
              <KV k="类型" v={d.deviceType || '—'} />
              <KV k="固件" v={d.firmwareVersion || '—'} />
              <KV k="通道 / 采样率" v={`${d.channelCount ?? '—'} ch · ${d.defaultSamplingRate ?? '—'} Hz`} />
              <KV k="绑定用户" v={bound ? (mine ? <span className="text-lime">我</span> : <span className="num">{bound}</span>) : '未绑定'} />
              <KV k="最后在线" v={<span className="text-xs">{dateTime(d.lastSeen)}</span>} />
              {st && (
                <div className="mt-3 rounded-xl border border-line bg-void/40 p-3 text-xs">
                  {st === 'loading' ? (
                    <Spinner className="h-3 w-3" />
                  ) : typeof st === 'string' ? (
                    <span className="text-danger">{st}</span>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <span>实时 {st.status}</span>
                      <span className="flex items-center gap-1"><Battery className="h-3 w-3" />{st.battery ?? '—'}%</span>
                      <span>当前 Session {st.currentSessionId ? `#${st.currentSessionId}` : '—'}</span>
                      <span>lastSeen {dateTime(st.lastSeen).slice(11)}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-sm" onClick={() => void loadStatus(d.deviceId)}>
                  <RefreshCw className="h-3 w-3" />实时状态
                </button>
                {!bound && user && (
                  <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => act(`b-${d.deviceId}`, () => api.devices.bind(d.deviceId, user.userId), '已绑定到当前用户')}>
                    {busy === `b-${d.deviceId}` ? <Spinner className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}绑定到我
                  </button>
                )}
                {bound && (
                  <button className="btn btn-sm btn-danger" disabled={!!busy} onClick={() => act(`u-${d.deviceId}`, () => api.devices.unbind(d.deviceId), '已解绑')}>
                    {busy === `u-${d.deviceId}` ? <Spinner className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}解绑
                  </button>
                )}
              </div>
            </Card>
          )
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="注册设备">
        <form
          className="grid grid-cols-2 gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              const r = await api.devices.register(form)
              setOpen(false)
              setSecret(r)
              void list.reload()
            } catch (err) {
              toastErr(errMsg(err))
            }
          }}
        >
          <Field label="设备编码 deviceCode"><input className="input" required value={form.deviceCode} onChange={(e) => setForm({ ...form, deviceCode: e.target.value })} /></Field>
          <Field label="名称"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="类型"><input className="input" value={form.deviceType} onChange={(e) => setForm({ ...form, deviceType: e.target.value })} /></Field>
          <Field label="固件版本"><input className="input" value={form.firmwareVersion} onChange={(e) => setForm({ ...form, firmwareVersion: e.target.value })} /></Field>
          <Field label="通道数"><input className="input" type="number" min={1} max={12} value={form.channelCount} onChange={(e) => setForm({ ...form, channelCount: Number(e.target.value) })} /></Field>
          <Field label="默认采样率 Hz"><input className="input" type="number" min={500} max={4000} value={form.defaultSamplingRate} onChange={(e) => setForm({ ...form, defaultSamplingRate: Number(e.target.value) })} /></Field>
          <div className="col-span-2 flex justify-end gap-2 pt-2"><button type="button" className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary">注册</button></div>
        </form>
      </Modal>

      <Modal open={!!secret} onClose={() => setSecret(null)} title="设备注册成功 · 请立即保存设备密钥">
        {secret && (
          <div className="space-y-4">
            <div className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-[#ffe0a3]">
              <KeyRound className="mr-1 inline h-4 w-4" /> deviceSecret 仅返回这一次，Java 只保存其哈希值。关闭后无法再次查看。
            </div>
            <KV k="deviceId" v={<span className="num">{secret.deviceId}</span>} />
            <KV k="deviceCode" v={secret.deviceCode} />
            <div>
              <div className="label">deviceSecret（X-Device-Secret）</div>
              <div className="flex gap-2">
                <code className="num flex-1 break-all rounded-xl border border-line bg-void px-3 py-2 text-sm text-lime">{secret.deviceSecret}</code>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(secret.deviceSecret)
                      success('已复制')
                    } catch {
                      toastErr('复制失败，请手动选择复制')
                    }
                  }}
                >
                  <Copy className="h-3 w-3" />复制
                </button>
              </div>
            </div>
            <div className="flex justify-end"><button className="btn btn-primary" onClick={() => setSecret(null)}>我已保存</button></div>
          </div>
        )}
      </Modal>
    </div>
  )
}
