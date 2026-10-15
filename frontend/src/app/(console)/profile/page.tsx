'use client'
import { useEffect, useState } from 'react'
import { HeartPulse, Save, UserCircle2 } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Card, Disclaimer, ErrorBox, Field, KV, Loading, PageHeader, Spinner } from '@/components/ui'
import { isNum } from '@/lib/format'
import type { HealthProfile, UserProfile } from '@/lib/types'

export default function ProfilePage() {
  const { user, refresh } = useAuth()
  const { success, error: toastErr } = useToast()
  const uid = user?.userId
  const prof = useApi(() => (uid ? api.users.get(uid) : null), [uid])
  const health = useApi(() => (uid ? api.users.health(uid) : null), [uid])
  const [p, setP] = useState<Partial<UserProfile>>({})
  const [h, setH] = useState<Partial<HealthProfile>>({})
  const [saving, setSaving] = useState<string | null>(null)

  useEffect(() => {
    if (prof.data) setP(prof.data)
  }, [prof.data])
  useEffect(() => {
    if (health.data) setH(health.data)
  }, [health.data])

  const bmi = isNum(p.heightCm) && isNum(p.weightKg) && p.heightCm > 0 ? p.weightKg / (p.heightCm / 100) ** 2 : null

  const saveProfile = async () => {
    if (!uid) return
    setSaving('p')
    try {
      const { nickname, gender, age, heightCm, weightKg, occupation } = p
      await api.users.update(uid, { nickname, gender, age, heightCm, weightKg, occupation })
      success('个人资料已保存')
      void refresh()
      void prof.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setSaving(null)
    }
  }
  const saveHealth = async () => {
    if (!uid) return
    setSaving('h')
    try {
      const { averageSittingMinutes, exerciseFrequencyPerWeek, lowBackDiscomfort, remarks } = h
      await api.users.updateHealth(uid, { averageSittingMinutes, exerciseFrequencyPerWeek, lowBackDiscomfort, remarks })
      success('健康档案已保存')
      void health.reload()
    } catch (e) {
      toastErr(errMsg(e))
    } finally {
      setSaving(null)
    }
  }
  const num = (v: string) => (v === '' ? undefined : Number(v))

  return (
    <div>
      <PageHeader code="PROFILE" title="用户健康档案" subtitle="个人资料与久坐 / 运动习惯。该模块仅做健康管理辅助，不存储任何诊断结论。" />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card
          title="个人资料"
          icon={<UserCircle2 className="h-4 w-4" />}
          actions={
            <button className="btn btn-primary btn-sm" onClick={saveProfile} disabled={saving === 'p' || !prof.data}>
              {saving === 'p' ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />}保存
            </button>
          }
        >
          {prof.error && <ErrorBox error={prof.error} compact onRetry={prof.reload} />}
          {prof.loading && !prof.data && <Loading />}
          {prof.data && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="用户名"><input className="input opacity-60" value={user?.username || ''} disabled /></Field>
              <Field label="角色"><input className="input opacity-60" value={user?.role || ''} disabled /></Field>
              <Field label="昵称"><input className="input" value={p.nickname || ''} onChange={(e) => setP({ ...p, nickname: e.target.value })} /></Field>
              <Field label="性别">
                <select className="input" value={p.gender || ''} onChange={(e) => setP({ ...p, gender: e.target.value })}>
                  <option value="">未填写</option><option value="MALE">男 MALE</option><option value="FEMALE">女 FEMALE</option><option value="OTHER">其他 OTHER</option>
                </select>
              </Field>
              <Field label="年龄"><input className="input" type="number" value={p.age ?? ''} onChange={(e) => setP({ ...p, age: num(e.target.value) })} /></Field>
              <Field label="职业"><input className="input" value={p.occupation || ''} onChange={(e) => setP({ ...p, occupation: e.target.value })} /></Field>
              <Field label="身高 cm"><input className="input" type="number" step="0.1" value={p.heightCm ?? ''} onChange={(e) => setP({ ...p, heightCm: num(e.target.value) })} /></Field>
              <Field label="体重 kg"><input className="input" type="number" step="0.1" value={p.weightKg ?? ''} onChange={(e) => setP({ ...p, weightKg: num(e.target.value) })} /></Field>
              <div className="col-span-2"><KV k="BMI（自动计算）" v={bmi ? bmi.toFixed(1) : '—'} /></div>
            </div>
          )}
        </Card>
        <Card
          title="健康档案"
          icon={<HeartPulse className="h-4 w-4" />}
          actions={
            <button className="btn btn-primary btn-sm" onClick={saveHealth} disabled={saving === 'h' || (!health.data && !!health.loading)}>
              {saving === 'h' ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />}保存
            </button>
          }
        >
          {health.error && <ErrorBox error={health.error} compact onRetry={health.reload} />}
          {health.loading && !health.data && <Loading />}
          {!health.loading && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="日均久坐时长（分钟）"><input className="input" type="number" value={h.averageSittingMinutes ?? ''} onChange={(e) => setH({ ...h, averageSittingMinutes: num(e.target.value) })} /></Field>
              <Field label="每周运动次数"><input className="input" type="number" value={h.exerciseFrequencyPerWeek ?? ''} onChange={(e) => setH({ ...h, exerciseFrequencyPerWeek: num(e.target.value) })} /></Field>
              <label className="col-span-2 flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm">
                <input type="checkbox" className="accent-[#a6db50]" checked={!!h.lowBackDiscomfort} onChange={(e) => setH({ ...h, lowBackDiscomfort: e.target.checked })} />
                近期存在腰背部不适（自述，仅作健康管理参考）
              </label>
              <Field label="备注" className="col-span-2"><textarea className="input min-h-[100px]" value={h.remarks || ''} onChange={(e) => setH({ ...h, remarks: e.target.value })} /></Field>
              {isNum(h.averageSittingMinutes) && h.averageSittingMinutes >= 360 && (
                <div className="col-span-2 rounded-xl border border-warn/30 bg-warn/[0.06] px-3 py-2 text-xs text-[#ffe0a3]">
                  日均久坐 ≥ 6 小时，建议每 45–60 分钟起身活动 3–5 分钟。
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
      <Disclaimer className="mt-4" />
    </div>
  )
}
