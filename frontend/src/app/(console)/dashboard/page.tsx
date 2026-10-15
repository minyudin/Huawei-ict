'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Activity, ArrowRight, Boxes, Cpu, PlayCircle, Radio, ShieldAlert, Zap } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { PATCH_CHANNELS } from '@/lib/channels'
import type { Device } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { useRouteReady } from '@/context/RouteTransitionContext'
import { Card, Dot, Empty, ErrorBox, KV, Loading, PageHeader, ProgressBar, RiskBadge, Spinner, Stat, StatusBadge } from '@/components/ui'
import { stateColor } from '@/components/shell/Topbar'
import { dateTime, duration, isNum, pct, riskColor } from '@/lib/format'

const STEPS = ['获取设备', '创建 Session', '启动 Session', '启动仿真数据源', '进入实时监测']

export default function DashboardPage() {
  const router = useRouter()
  const { user } = useAuth()
  const { setSessionId, session } = useCurrentSession()
  const { error: toastErr, success } = useToast()
  const summary = useApi(() => api.dashboard.summary(), [], { interval: 10000, keepPrevious: true })
  const recent = useApi(
    () => api.sessions.list({ page: 1, pageSize: 6, userId: user?.role === 'USER' ? user.userId : undefined }),
    [user?.userId]
  )
  // sign-in transition: the overlay stays until the first screen of data has settled (data or error)
  const settled = (s: { data: unknown; error: unknown }) => s.data !== undefined || s.error !== null
  useRouteReady(settled(summary) && settled(recent))
  const [step, setStep] = useState(-1)
  const [startErr, setStartErr] = useState<string | null>(null)

  const quickStart = async () => {
    if (!user) return
    setStartErr(null)
    try {
      setStep(0)
      const devices = asList<Device>(await api.devices.list({ page: 1, pageSize: 20 }))
      const device = devices.find((d) => d.status === 'ONLINE') || devices[0]
      if (!device) throw new Error('没有可用设备，请先在「设备管理」中注册设备')
      setStep(1)
      const created = await api.sessions.create({
        userId: user.userId,
        subjectId: null,
        deviceId: device.deviceId,
        protocol: 'PROLONGED_SITTING',
        samplingRate: 1000,
        channels: PATCH_CHANNELS, // FES patch: 12 electrodes CH1..CH12
        sourceType: 'SIMULATION',
        remarks: '一键仿真监测（Dashboard）'
      })
      setStep(2)
      await api.sessions.start(created.sessionId)
      setStep(3)
      await api.sessions.startSimulation(created.sessionId, { profile: 'PROLONGED_SITTING', timeScale: 20, startSecond: 0, seed: 42 })
      setStep(4)
      setSessionId(created.sessionId)
      success(`仿真监测已开始 · Session #${created.sessionId}`)
      router.push('/monitor')
    } catch (e) {
      setStartErr(errMsg(e))
      toastErr(errMsg(e))
      setStep(-1)
    }
  }

  const s = summary.data
  const latest = s?.latestSession

  return (
    <div>
      <PageHeader
        code="DASHBOARD"
        title={`你好，${user?.nickname || user?.username || ''}`}
        subtitle="腰部神经肌肉疲劳监测总览 · 感知 → 识别 → 风险 → 干预 → 复测"
        actions={
          <button className="btn btn-primary !px-5 !py-2.5" onClick={quickStart} disabled={step >= 0}>
            {step >= 0 ? <Spinner /> : <Zap className="h-4 w-4" />}一键开始仿真监测
          </button>
        }
      />

      {step >= 0 && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="card mb-5 flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
          {STEPS.map((t, i) => (
            <span key={t} className="flex items-center gap-2" style={{ color: i < step ? '#a6db50' : i === step ? '#fff' : '#7d8b90' }}>
              {i === step ? <Spinner className="h-3 w-3" /> : <Dot color={i < step ? '#a6db50' : '#3a4649'} />}
              {t}
              {i < STEPS.length - 1 && <ArrowRight className="h-3 w-3 text-dim" />}
            </span>
          ))}
        </motion.div>
      )}
      {startErr && (
        <div className="mb-5">
          <ErrorBox error={new Error(`一键启动失败：${startErr}`)} compact />
        </div>
      )}

      {summary.error && !s && <ErrorBox error={summary.error} onRetry={summary.reload} />}
      {summary.loading && !s && <Loading />}

      {s && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="在线设备" value={s.onlineDevices ?? 0} hint={<Link href="/devices" className="hover:text-white">设备管理 →</Link>} />
            <Stat label="运行中 Session" value={s.runningSessions ?? 0} color={s.runningSessions ? '#a6db50' : undefined} />
            <Stat label="今日检测" value={s.todaySessions ?? 0} unit="次" />
            <Stat label="今日高风险事件" value={s.todayHighRiskEvents ?? 0} color={s.todayHighRiskEvents ? '#ff5c6c' : undefined} hint={<Link href="/risk" className="hover:text-white">风险预警 →</Link>} />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-3">
            <Card title="最新 Session" icon={<Radio className="h-4 w-4" />} className="xl:col-span-2">
              {latest ? (
                <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
                  <div>
                    <div className="num text-lg text-white">#{latest.sessionId}</div>
                    <div className="mt-2 flex gap-2">
                      {latest.status && <StatusBadge status={latest.status} />}
                      <RiskBadge level={latest.riskLevel} score={latest.riskScore} />
                    </div>
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setSessionId(latest.sessionId)
                          router.push('/monitor')
                        }}
                      >
                        <Activity className="h-3.5 w-3.5" /> 实时监测
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setSessionId(latest.sessionId)
                          router.push('/analysis')
                        }}
                      >
                        AI 分析
                      </button>
                      <Link className="btn btn-sm" href={`/history/${latest.sessionId}`}>报告</Link>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-dim">
                        <span>CNN 疲劳概率</span>
                        <span className="num text-white">{pct(latest.fatigueProbability)}</span>
                      </div>
                      <ProgressBar value={isNum(latest.fatigueProbability) ? latest.fatigueProbability * 100 : null} color="#50b9af" />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-dim">
                        <span>风险评分 Risk Score</span>
                        <span className="num text-white">{isNum(latest.riskScore) ? Math.round(latest.riskScore) : '—'}</span>
                      </div>
                      <ProgressBar value={latest.riskScore} color={riskColor(latest.riskLevel, latest.riskScore)} />
                    </div>
                  </div>
                </div>
              ) : (
                <Empty text="还没有监测记录" hint="点击右上角「一键开始仿真监测」，几分钟内即可看到论文三阶段疲劳演化。" />
              )}
            </Card>

            <Card title="系统服务" icon={<Cpu className="h-4 w-4" />} actions={<Link href="/cloud" className="text-xs text-dim hover:text-white">云架构 →</Link>}>
              {(['mysql', 'redis', 'pythonAi', 'knowledge'] as const).map((k) => (
                <KV
                  key={k}
                  k={{ mysql: 'RDS MySQL', redis: 'DCS Redis', pythonAi: 'backend-ai (MindSpore)', knowledge: 'knowledge-service (RAG)' }[k]}
                  v={
                    <span className="flex items-center justify-end gap-2">
                      <Dot color={stateColor(s.services?.[k] as string | undefined)} />
                      {s.services?.[k] || 'UNKNOWN'}
                    </span>
                  }
                />
              ))}
              <KV k={<span className="flex items-center gap-2"><Boxes className="h-3.5 w-3.5" />生产模型</span>} v={<span className="text-lime">{s.productionModel || '—'}</span>} />
            </Card>
          </div>
        </>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="最近 Session" icon={<PlayCircle className="h-4 w-4" />} className="xl:col-span-2" actions={<Link href="/history" className="text-xs text-dim hover:text-white">全部 →</Link>}>
          {recent.error && <ErrorBox error={recent.error} compact onRetry={recent.reload} />}
          {recent.loading && !recent.data && <Loading />}
          {recent.data && recent.data.records?.length === 0 && <Empty text="暂无 Session" />}
          {recent.data && recent.data.records?.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table-x">
                <thead>
                  <tr>
                    <th>Session</th>
                    <th>状态</th>
                    <th>协议</th>
                    <th>开始时间</th>
                    <th>时长</th>
                    <th>风险</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {recent.data.records.map((r) => (
                    <tr key={r.sessionId}>
                      <td className="num text-white">#{r.sessionId}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td>{r.protocol}</td>
                      <td className="num">{dateTime(r.startTime)}</td>
                      <td className="num">{duration(r.durationSeconds)}</td>
                      <td><RiskBadge score={r.latestRiskScore} /></td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => setSessionId(r.sessionId)}>
                          设为当前
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="监测闭环" icon={<ShieldAlert className="h-4 w-4" />}>
          <ol className="space-y-3 text-sm">
            {[
              ['感知', '柔性 sEMG 贴片 · 双侧腰肌 LEFT / RIGHT', '/monitor'],
              ['识别', '多视图 CNN（paper-multiview-v1）', '/analysis'],
              ['风险', 'P_fatigue · MPR · 久坐 · 基线偏离', '/risk'],
              ['干预', '起身 / 拉伸 / 调整坐姿', '/intervention'],
              ['复测', '干预前后量化对比', '/intervention']
            ].map(([a, b, href], i) => (
              <li key={a}>
                <Link href={href} className="flex items-start gap-3 rounded-xl p-2 transition hover:bg-white/[0.03]">
                  <span className="num mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-lime/40 text-[11px] text-lime">{i + 1}</span>
                  <span>
                    <span className="text-white">{a}</span>
                    <span className="block text-xs text-dim">{b}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {session && <div className="mt-3 text-[11px] text-dim">当前 Session #{session.sessionId} · {session.status}</div>}
        </Card>
      </div>
    </div>
  )
}
