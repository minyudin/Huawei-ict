'use client'
// =============================================================================
// First use: informed consent (stored server-side, once per account), then a four-step guide (once per browser,
// can be reopened from 健康档案). Decided from a fresh /auth/me so a stale cached user never flashes the dialog.
// =============================================================================
import { useEffect, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { api, errMsg } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { UserBrief } from '@/lib/types'
import { Button, Spinner } from './ui'

export const TOUR_EVENT = 'myoguard:tour'
const tourKey = (uid: string) => `myoguard.tour.${uid}`

const CONSENT: { title: string; text: string }[] = [
  { title: '采集什么', text: '腰部表面肌电（sEMG）信号、由信号计算出的特征和风险评分，以及你在健康档案里填写的资料。' },
  { title: '用来做什么', text: '腰部肌肉疲劳监测、久坐提醒和健康管理辅助。结果由机器学习模型估计，不作为临床诊断依据。' },
  { title: '谁能看到', text: '数据保存在本系统的服务器上，只有你本人，以及按权限获得授权的科研人员和管理员可以查看。' },
  { title: '你的权利', text: '你可以随时删除自己的会话记录。如需撤回同意或注销账号，请联系管理员。' },
  { title: '佩戴安全', text: '如果贴片部位出现发红、瘙痒等皮肤不适，请立即停止佩戴。' }
]

const STEPS: { title: string; text: string }[] = [
  {
    title: '开始一次监测',
    text: '点左上角「开始监测」。有贴片时选择一台在线设备；没有设备时可以选「仿真」，页面会标注为仿真数据；也可以导入 CSV 文件。'
  },
  { title: '看实时状态', text: '监测中可以看到 12 通道肌电波形、信号质量和实时风险评分。风险 0–30 为低，31–60 为中，61–100 为高。' },
  { title: '收到提醒后活动一下', text: '风险升高时系统会提醒你起身拉伸。完成干预后，报告里会对比干预前后的变化。' },
  { title: '回顾与追问', text: '会话结束后可以查看分析、报告和个人基线。右侧助手可以回答腰部健康和肌电相关的问题。' }
]

function Dialog({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-ink/20 px-4 print:hidden">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="font-hmos w-full max-w-[540px] rounded-2xl border border-[#EAE7DF] bg-[#FBFAF7] p-8 shadow-[0_24px_64px_rgba(20,20,20,0.14)]"
      >
        {children}
      </div>
    </div>
  )
}

export default function Onboarding() {
  const { user, refresh, logout } = useAuth()
  const [me, setMe] = useState<UserBrief | null>(null)
  const [mode, setMode] = useState<'consent' | 'tour' | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!user?.userId) return
    let alive = true
    api.auth
      .me()
      .then((m) => alive && setMe(m))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [user?.userId])

  useEffect(() => {
    if (!me) return
    if (!me.consentAt) setMode('consent')
    else if (!localStorage.getItem(tourKey(me.userId))) setMode('tour')
  }, [me])

  useEffect(() => {
    const open = () => {
      setStep(0)
      setMode('tour')
    }
    window.addEventListener(TOUR_EVENT, open)
    return () => window.removeEventListener(TOUR_EVENT, open)
  }, [])

  const agree = async () => {
    setBusy(true)
    setErr(null)
    try {
      const m = await api.auth.consent()
      void refresh()
      setMe(m)
      setStep(0)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const finish = () => {
    if (me) localStorage.setItem(tourKey(me.userId), new Date().toISOString())
    setMode(null)
  }

  if (mode === 'consent') {
    return (
      <Dialog label="知情同意">
        <p className="text-[12px] tracking-[0.12em] text-teal">首次使用</p>
        <h2 className="mt-2 text-[22px] font-medium text-ink">知情同意</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink/55">开始使用 MyoGuard 前，请先了解我们会如何处理你的数据。</p>
        <ul className="mt-6 divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
          {CONSENT.map((c) => (
            <li key={c.title} className="grid grid-cols-[84px_1fr] gap-4 py-3 text-[13px] leading-relaxed">
              <span className="text-ink/45">{c.title}</span>
              <span className="text-ink/80">{c.text}</span>
            </li>
          ))}
        </ul>
        <label className="mt-6 flex cursor-pointer items-center gap-2.5 text-[14px] text-ink/80">
          <input type="checkbox" className="h-3.5 w-3.5 accent-[#50B9AF]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          我已阅读并同意以上内容
        </label>
        {err && <p className="mt-3 text-[13px] text-[#9E4A44]">{err}</p>}
        <div className="mt-7 flex items-center justify-between gap-3">
          <button type="button" onClick={() => void logout()} className="text-[13px] text-ink/45 transition-colors hover:text-ink">
            不同意，退出登录
          </button>
          <Button onClick={() => void agree()} disabled={!agreed || busy}>
            {busy && <Spinner className="h-3.5 w-3.5" />}同意并继续
          </Button>
        </div>
      </Dialog>
    )
  }

  if (mode === 'tour') {
    const s = STEPS[step]
    const last = step === STEPS.length - 1
    return (
      <Dialog label="使用引导">
        <div className="flex items-center justify-between">
          <p className="text-[12px] tabular-nums tracking-[0.12em] text-teal">
            使用引导 · {step + 1} / {STEPS.length}
          </p>
          <button type="button" onClick={finish} className="text-[13px] text-ink/45 transition-colors hover:text-ink">
            跳过
          </button>
        </div>
        <h2 className="mt-4 text-[22px] font-medium text-ink">{s.title}</h2>
        <p className="mt-3 min-h-[72px] text-[14px] leading-[1.8] text-ink/70">{s.text}</p>
        {last && (
          <Link href="/guide" onClick={finish} className="mt-2 inline-block text-[13px] text-teal underline-offset-4 hover:underline">
            查看完整使用说明 →
          </Link>
        )}
        <div className="mt-8 flex items-center justify-between">
          <div className="flex gap-1.5">
            {STEPS.map((_, i) => (
              <span key={i} className={clsx('h-1.5 rounded-full transition-all', i === step ? 'w-5 bg-teal' : 'w-1.5 bg-[#DEDAD0]')} />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="secondary" onClick={() => setStep(step - 1)}>
                上一步
              </Button>
            )}
            <Button onClick={() => (last ? finish() : setStep(step + 1))}>{last ? '开始使用' : '下一步'}</Button>
          </div>
        </div>
      </Dialog>
    )
  }
  return null
}
