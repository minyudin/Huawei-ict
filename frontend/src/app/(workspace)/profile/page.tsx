'use client'
// =============================================================================
// 健康档案 (/profile) — personal details and sitting / exercise habits. No cards: two sections of fields,
// each with its own save, feedback as inline text. Stores no diagnosis.
// =============================================================================
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { DISCLAIMER, isNum } from '@/lib/format'
import type { HealthProfile, UserProfile } from '@/lib/types'
import { confirmDialog, Button, ErrorState, Field, INPUT_CLS, LoadingState, PageHeading, Section, Spinner } from '@/components/workspace/ui'
import { TOUR_EVENT } from '@/components/workspace/Onboarding'

const ROLE_LABEL: Record<string, string> = { USER: '普通用户', RESEARCHER: '科研人员', ADMIN: '管理员' }
type Note = { ok: boolean; text: string } | null

function SaveRow({ onSave, busy, disabled, note, secondary }: { onSave: () => void; busy: boolean; disabled?: boolean; note: Note; secondary?: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-4">
      <Button variant={secondary ? 'secondary' : 'primary'} onClick={onSave} disabled={busy || disabled}>
        {busy && <Spinner className="h-3.5 w-3.5" />}保存
      </Button>
      {note && <span className={clsx('text-[13px]', note.ok ? 'text-ink-3' : 'text-err')}>{note.text}</span>}
    </div>
  )
}

function DemoReset() {
  const [who, setWho] = useState('demo')
  const [opts, setOpts] = useState({ startSimulation: true, resetConsent: true })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<Note>(null)

  const run = async () => {
    if (!(await confirmDialog({ title: `重置 ${who.trim()} 的演示数据？`, body: '进行中的会话会被结束，未读通知会标为已读。', confirmText: '重置', danger: true }))) return
    setBusy(true)
    setNote(null)
    try {
      const r = await api.auth.resetDemo({ username: who.trim(), ...opts })
      setNote({
        ok: true,
        text: [
          `已结束 ${r.finishedSessions.length} 个进行中的会话`,
          `${r.clearedNotifications} 条未读通知标为已读`,
          r.consentReset ? '知情同意已清除，下次登录会重新弹出' : null,
          r.newSessionId ? `已开始新的 1 小时仿真 #${r.newSessionId.slice(-6)}（×20，约 3 分钟跑完）` : null
        ]
          .filter(Boolean)
          .join('；') + '。'
      })
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-12">
      <p className="text-[14px] text-ink">重置演示数据</p>
      <p className="mt-1 text-[12px] text-ink-3">演示前使用：结束该账号进行中的会话，清掉未读通知。历史会话和报告都会保留，不会删除。</p>
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="用户名" className="w-full max-w-[200px]">
          <input className={INPUT_CLS} value={who} onChange={(e) => setWho(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 pb-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={opts.startSimulation} onChange={(e) => setOpts({ ...opts, startSimulation: e.target.checked })} />
          重新跑一次 1 小时仿真
        </label>
        <label className="flex items-center gap-2 pb-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={opts.resetConsent} onChange={(e) => setOpts({ ...opts, resetConsent: e.target.checked })} />
          清除知情同意
        </label>
        <Button variant="secondary" onClick={() => void run()} disabled={busy || !who.trim()}>
          {busy && <Spinner className="h-3.5 w-3.5" />}一键重置
        </Button>
      </div>
      {note && <p className={clsx('mt-4 text-[13px]', note.ok ? 'text-ink-2' : 'text-err')}>{note.text}</p>}
    </div>
  )
}

function Security({ admin }: { admin: boolean }) {
  const [pw, setPw] = useState({ old: '', next: '', again: '' })
  const [busy, setBusy] = useState<'pw' | 'reset' | null>(null)
  const [note, setNote] = useState<Note>(null)
  const [who, setWho] = useState('')
  const [reset, setReset] = useState<{ ok: boolean; text: string; temp?: string } | null>(null)

  const change = async () => {
    if (pw.next.length < 6) return setNote({ ok: false, text: '新密码至少 6 位。' })
    if (pw.next !== pw.again) return setNote({ ok: false, text: '两次输入的新密码不一致。' })
    setBusy('pw')
    setNote(null)
    try {
      await api.auth.changePassword(pw.old, pw.next)
      setPw({ old: '', next: '', again: '' })
      setNote({ ok: true, text: '密码已修改，下次登录请使用新密码。' })
    } catch (e) {
      setNote({ ok: false, text: errMsg(e) })
    } finally {
      setBusy(null)
    }
  }
  const doReset = async () => {
    setBusy('reset')
    setReset(null)
    try {
      const r = await api.auth.resetPassword(who.trim())
      setReset({ ok: true, text: `已为 ${r.username} 生成临时密码，请转告本人，登录后在这里修改：`, temp: r.temporaryPassword })
      setWho('')
    } catch (e) {
      setReset({ ok: false, text: errMsg(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section title="账号安全">
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-3">
        <Field label="当前密码">
          <input className={INPUT_CLS} type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
        </Field>
        <Field label="新密码（至少 6 位）">
          <input className={INPUT_CLS} type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        </Field>
        <Field label="再次输入新密码">
          <input className={INPUT_CLS} type="password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />
        </Field>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button variant="secondary" onClick={() => void change()} disabled={busy !== null || !pw.old || !pw.next || !pw.again}>
          {busy === 'pw' && <Spinner className="h-3.5 w-3.5" />}修改密码
        </Button>
        {note && <span className={clsx('text-[13px]', note.ok ? 'text-ink-3' : 'text-err')}>{note.text}</span>}
      </div>

      {admin && (
        <div className="mt-12">
          <p className="text-[14px] text-ink">重置其他用户的密码</p>
          <p className="mt-1 text-[12px] text-ink-3">用户忘记密码时，由管理员生成一个临时密码。临时密码只显示这一次。</p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Field label="用户名" className="w-full max-w-[280px]">
              <input className={INPUT_CLS} value={who} onChange={(e) => setWho(e.target.value)} />
            </Field>
            <Button variant="secondary" onClick={() => void doReset()} disabled={busy !== null || !who.trim()}>
              {busy === 'reset' && <Spinner className="h-3.5 w-3.5" />}生成临时密码
            </Button>
          </div>
          {reset && (
            <p className={clsx('mt-4 text-[13px]', reset.ok ? 'text-ink-2' : 'text-err')}>
              {reset.text}
              {reset.temp && <code className="ml-2 select-all rounded-md bg-g-150 px-2 py-1 font-mono text-[13px] text-ink">{reset.temp}</code>}
            </p>
          )}
        </div>
      )}

      {admin && <DemoReset />}

      <div className="mt-12 flex items-center justify-between text-[13px]">
        <span className="text-ink-3">首次使用引导</span>
        <button type="button" onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))} className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          重新查看
        </button>
      </div>
    </Section>
  )
}

export default function ProfilePage() {
  const { user, refresh } = useAuth()
  const uid = user?.userId
  const prof = useApi(() => (uid ? api.users.get(uid) : null), [uid])
  const health = useApi(() => (uid ? api.users.health(uid) : null), [uid])
  const [p, setP] = useState<Partial<UserProfile>>({})
  const [h, setH] = useState<Partial<HealthProfile>>({})
  const [saving, setSaving] = useState<'p' | 'h' | null>(null)
  const [noteP, setNoteP] = useState<Note>(null)
  const [noteH, setNoteH] = useState<Note>(null)

  useEffect(() => {
    if (prof.data) setP(prof.data)
  }, [prof.data])
  useEffect(() => {
    if (health.data) setH(health.data)
  }, [health.data])

  const bmi = isNum(p.heightCm) && isNum(p.weightKg) && p.heightCm > 0 ? p.weightKg / (p.heightCm / 100) ** 2 : null
  const num = (v: string) => (v === '' ? undefined : Number(v))

  const saveProfile = async () => {
    if (!uid) return
    setSaving('p')
    setNoteP(null)
    try {
      const { nickname, gender, age, heightCm, weightKg, occupation } = p
      await api.users.update(uid, { nickname, gender, age, heightCm, weightKg, occupation })
      setNoteP({ ok: true, text: '已保存。' })
      void refresh()
      void prof.reload()
    } catch (e) {
      setNoteP({ ok: false, text: errMsg(e) })
    } finally {
      setSaving(null)
    }
  }
  const saveHealth = async () => {
    if (!uid) return
    setSaving('h')
    setNoteH(null)
    try {
      const { averageSittingMinutes, exerciseFrequencyPerWeek, lowBackDiscomfort, remarks } = h
      await api.users.updateHealth(uid, { averageSittingMinutes, exerciseFrequencyPerWeek, lowBackDiscomfort, remarks })
      setNoteH({ ok: true, text: '已保存。' })
      void health.reload()
    } catch (e) {
      setNoteH({ ok: false, text: errMsg(e) })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="space-y-14">
      <PageHeading title="健康档案" subtitle="个人资料与久坐、运动习惯，用于个性化提醒。这里只做健康管理辅助，不保存任何诊断结论。" />

      <Section title="个人资料" meta={user ? `${user.username} · ${ROLE_LABEL[user.role ?? ''] ?? user.role ?? ''}` : undefined}>
        {prof.error && !prof.data && <ErrorState message={prof.error.message} onRetry={prof.reload} />}
        {prof.loading && !prof.data && <LoadingState />}
        {prof.data && (
          <>
            <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
              <Field label="昵称">
                <input className={INPUT_CLS} value={p.nickname || ''} onChange={(e) => setP({ ...p, nickname: e.target.value })} />
              </Field>
              <Field label="性别">
                <select className={INPUT_CLS} value={p.gender || ''} onChange={(e) => setP({ ...p, gender: e.target.value })}>
                  <option value="">未填写</option>
                  <option value="MALE">男</option>
                  <option value="FEMALE">女</option>
                  <option value="OTHER">其他</option>
                </select>
              </Field>
              <Field label="年龄">
                <input className={clsx(INPUT_CLS, 'tabular-nums')} type="number" min={0} value={p.age ?? ''} onChange={(e) => setP({ ...p, age: num(e.target.value) })} />
              </Field>
              <Field label="职业">
                <input className={INPUT_CLS} value={p.occupation || ''} onChange={(e) => setP({ ...p, occupation: e.target.value })} />
              </Field>
              <Field label="身高（cm）">
                <input className={clsx(INPUT_CLS, 'tabular-nums')} type="number" step="0.1" value={p.heightCm ?? ''} onChange={(e) => setP({ ...p, heightCm: num(e.target.value) })} />
              </Field>
              <Field label="体重（kg）">
                <input className={clsx(INPUT_CLS, 'tabular-nums')} type="number" step="0.1" value={p.weightKg ?? ''} onChange={(e) => setP({ ...p, weightKg: num(e.target.value) })} />
              </Field>
            </div>
            <p className="mt-5 text-[13px] text-ink-3">
              BMI <span className="ml-1 tabular-nums text-ink">{bmi ? bmi.toFixed(1) : '—'}</span>
              <span className="ml-2 text-[12px] text-ink-3">根据身高体重自动计算</span>
            </p>
            <SaveRow onSave={saveProfile} busy={saving === 'p'} note={noteP} />
          </>
        )}
      </Section>

      <Section title="久坐与运动习惯">
        {health.error && !health.data && <ErrorState message={health.error.message} onRetry={health.reload} />}
        {health.loading && !health.data && <LoadingState />}
        {!health.loading && (
          <>
            <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
              <Field label="日均久坐时长（分钟）">
                <input
                  className={clsx(INPUT_CLS, 'tabular-nums')}
                  type="number"
                  min={0}
                  value={h.averageSittingMinutes ?? ''}
                  onChange={(e) => setH({ ...h, averageSittingMinutes: num(e.target.value) })}
                />
              </Field>
              <Field label="每周运动次数">
                <input
                  className={clsx(INPUT_CLS, 'tabular-nums')}
                  type="number"
                  min={0}
                  value={h.exerciseFrequencyPerWeek ?? ''}
                  onChange={(e) => setH({ ...h, exerciseFrequencyPerWeek: num(e.target.value) })}
                />
              </Field>
              <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-ink-2 md:col-span-2">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-teal"
                  checked={!!h.lowBackDiscomfort}
                  onChange={(e) => setH({ ...h, lowBackDiscomfort: e.target.checked })}
                />
                近期有腰背部不适
                <span className="text-[12px] text-ink-3">自述，仅作健康管理参考</span>
              </label>
              <Field label="备注" className="md:col-span-2">
                <textarea
                  className={clsx(INPUT_CLS, 'h-auto min-h-[104px] py-2 leading-relaxed')}
                  value={h.remarks || ''}
                  onChange={(e) => setH({ ...h, remarks: e.target.value })}
                />
              </Field>
            </div>
            {isNum(h.averageSittingMinutes) && h.averageSittingMinutes >= 360 && (
              <p className="mt-5 flex items-start gap-2 text-[13px] leading-relaxed text-ink-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
                日均久坐超过 6 小时，建议每 45–60 分钟起身活动 3–5 分钟。
              </p>
            )}
            <SaveRow secondary onSave={saveHealth} busy={saving === 'h'} note={noteH} />
          </>
        )}
      </Section>

      <Security admin={user?.role === 'ADMIN'} />

      <p className="text-[12px] text-ink-3">{DISCLAIMER}</p>
    </div>
  )
}
