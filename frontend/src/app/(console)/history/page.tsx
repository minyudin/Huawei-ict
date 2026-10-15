'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { EChartsOption } from 'echarts'
import { CalendarDays, FileText, History, PlayCircle, Trash2, TrendingUp } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSession } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { Card, Disclaimer, Empty, ErrorBox, KV, Loading, PageHeader, Pager, RiskBadge, Stat, StatusBadge, Tabs } from '@/components/ui'
import EChart from '@/components/charts/EChart'
import { axis, base, C } from '@/components/charts/theme'
import { STATUS_TEXT, dateTime, duration, isNum, pct, today } from '@/lib/format'
import type { SessionDetail, SessionStatus, TrendPoint } from '@/lib/types'

type Tab = 'sessions' | 'daily' | 'trend'
const STATUSES: (SessionStatus | '')[] = ['', 'RUNNING', 'PAUSED', 'FINISHED', 'CREATED', 'CANCELLED', 'ERROR']

const DAILY_LABELS: Record<string, string> = {
  sessionCount: '检测次数',
  totalDurationSeconds: '总监测时长',
  averageRisk: '平均风险',
  maxRisk: '最高风险',
  averageFatigueProbability: '平均疲劳概率',
  highRiskEvents: '高风险事件',
  highRiskDurationSeconds: '高风险时长',
  interventionCount: '干预次数',
  totalSittingMinutes: '久坐分钟'
}
function dailyValue(k: string, v: unknown) {
  if (!isNum(v)) return String(v ?? '—')
  if (k.endsWith('Seconds')) return duration(v)
  if (k.toLowerCase().includes('probability')) return pct(v)
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

export default function HistoryPage() {
  const [tab, setTab] = useState<Tab>('sessions')
  return (
    <div>
      <PageHeader
        code="08 · HISTORY & REPORTS"
        title="历史报告中心"
        subtitle="每次检测的结构化报告、每日检测与 7 / 30 天趋势，支持 AI 自然语言报告与打印导出。"
        actions={
          <Tabs
            tabs={[
              { key: 'sessions', label: '会话列表' },
              { key: 'daily', label: '日报' },
              { key: 'trend', label: '趋势' }
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />
      {tab === 'sessions' && <SessionsTab />}
      {tab === 'daily' && <DailyTab />}
      {tab === 'trend' && <TrendTab />}
      <Disclaimer className="mt-4" />
    </div>
  )
}

function SessionsTab() {
  const { user } = useAuth()
  const router = useRouter()
  const { setSessionId, sessionId } = useCurrentSession()
  const { success, error: toastErr } = useToast()
  const [status, setStatus] = useState<SessionStatus | ''>('')
  const [page, setPage] = useState(1)
  const mineOnly = user?.role === 'USER'
  const [onlyMine, setOnlyMine] = useState(true)
  const list = useApi(
    () => api.sessions.list({ page, pageSize: 15, status: status || undefined, userId: mineOnly || onlyMine ? user?.userId : undefined }),
    [page, status, onlyMine, user?.userId]
  )
  const recs: SessionDetail[] = list.data?.records || []

  return (
    <Card
      title="Session 列表"
      icon={<History className="h-4 w-4" />}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input !w-36 !py-1.5"
            value={status}
            onChange={(e) => {
              setPage(1)
              setStatus(e.target.value as SessionStatus | '')
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s ? STATUS_TEXT[s as SessionStatus] : '全部状态'}</option>
            ))}
          </select>
          {!mineOnly && (
            <label className="flex items-center gap-1.5 text-xs text-dim">
              <input type="checkbox" className="accent-[#a6db50]" checked={onlyMine} onChange={(e) => { setPage(1); setOnlyMine(e.target.checked) }} />
              仅我的
            </label>
          )}
        </div>
      }
    >
      {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && recs.length === 0 && <Empty text="没有符合条件的 Session" />}
      {recs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table-x">
            <thead>
              <tr>
                <th>Session</th>
                <th>状态</th>
                <th>来源</th>
                <th>协议</th>
                <th>开始</th>
                <th>时长</th>
                <th>疲劳概率</th>
                <th>风险</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {recs.map((r) => (
                <tr key={r.sessionId} className={sessionId === r.sessionId ? 'bg-lime/[0.04]' : ''}>
                  <td className="num text-white">#{r.sessionId}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="text-xs">{r.sourceType || '—'}</td>
                  <td className="text-xs">{r.protocol}</td>
                  <td className="num text-xs">{dateTime(r.startTime)}</td>
                  <td className="num">{duration(r.durationSeconds)}</td>
                  <td className="num">{pct(r.latestFatigueProbability)}</td>
                  <td><RiskBadge score={r.latestRiskScore} /></td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <button className="btn btn-ghost btn-sm" onClick={() => setSessionId(r.sessionId)}>设为当前</button>
                      <Link className="btn btn-sm" href={`/history/${r.sessionId}`}><FileText className="h-3 w-3" />报告</Link>
                      {r.status === 'FINISHED' && (
                        <button className="btn btn-sm" onClick={() => router.push(`/replay?sessionId=${r.sessionId}`)}>
                          <PlayCircle className="h-3 w-3" />回放
                        </button>
                      )}
                      <button
                        className="btn btn-ghost btn-sm text-danger"
                        title="软删除"
                        onClick={async () => {
                          if (!window.confirm(`确定删除 Session #${r.sessionId}？（软删除）`)) return
                          try {
                            await api.sessions.remove(r.sessionId)
                            success('已删除')
                            if (sessionId === r.sessionId) setSessionId(null)
                            void list.reload()
                          } catch (e) {
                            toastErr(errMsg(e))
                          }
                        }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pager page={page} pages={list.data.pages || 1} onChange={setPage} />}
    </Card>
  )
}

function DailyTab() {
  const { user } = useAuth()
  const [date, setDate] = useState(today())
  const daily = useApi(() => (user ? api.reports.daily(user.userId, date) : null), [user?.userId, date])
  const d = daily.data
  const entries = d ? Object.entries(d).filter(([k, v]) => isNum(v) && k !== 'userId') : []
  const sessions = d ? asList<SessionDetail>(d.sessions) : []
  return (
    <Card
      title="用户日报"
      icon={<CalendarDays className="h-4 w-4" />}
      actions={<input type="date" className="input !w-44 !py-1.5" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />}
    >
      {daily.error && <ErrorBox error={daily.error} onRetry={daily.reload} />}
      {daily.loading && !d && <Loading />}
      {d && entries.length === 0 && sessions.length === 0 && <Empty text={`${date} 无检测记录`} />}
      {entries.length > 0 && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {entries.map(([k, v]) => (
            <Stat key={k} label={DAILY_LABELS[k] || k} value={dailyValue(k, v)} />
          ))}
        </div>
      )}
      {Array.isArray(d?.keyFindings) && (
        <ul className="mt-4 list-inside list-disc text-sm text-soft">
          {(d!.keyFindings as string[]).map((x) => <li key={x}>{x}</li>)}
        </ul>
      )}
      {sessions.length > 0 && (
        <div className="mt-5">
          {sessions.map((s) => (
            <KV
              key={s.sessionId}
              k={<Link href={`/history/${s.sessionId}`} className="num hover:text-white">#{s.sessionId} · {dateTime(s.startTime).slice(11)}</Link>}
              v={<span className="flex items-center gap-2">{duration(s.durationSeconds)} <RiskBadge score={s.latestRiskScore} /></span>}
            />
          ))}
        </div>
      )}
    </Card>
  )
}

function TrendTab() {
  const { user } = useAuth()
  const [range, setRange] = useState<'7d' | '30d'>('7d')
  const trend = useApi(() => (user ? api.reports.trend(user.userId, range) : null), [user?.userId, range])
  const pts = useMemo(() => asList<TrendPoint>(trend.data).sort((a, b) => String(a.date).localeCompare(String(b.date))), [trend.data])
  const option = useMemo<EChartsOption>(
    () =>
      base({
        grid: { left: 44, right: 44, top: 34, bottom: 30 },
        legend: { data: ['平均风险', '最高风险', '平均疲劳概率 %', '检测次数'] },
        xAxis: axis(undefined, { type: 'category', data: pts.map((p) => String(p.date).slice(5)), splitLine: { show: false } }) as EChartsOption['xAxis'],
        yAxis: [
          axis(undefined, { type: 'value', min: 0, max: 100 }),
          axis('次', { type: 'value', minInterval: 1, splitLine: { show: false } })
        ] as EChartsOption['yAxis'],
        series: [
          { name: '检测次数', type: 'bar', yAxisIndex: 1, data: pts.map((p) => p.sessionCount ?? 0), itemStyle: { color: 'rgba(255,255,255,0.10)', borderRadius: 4 }, barWidth: 14 },
          { name: '平均风险', type: 'line', smooth: true, data: pts.map((p) => (isNum(p.averageRisk) ? +p.averageRisk.toFixed(1) : null)), lineStyle: { color: C.warn, width: 2 }, itemStyle: { color: C.warn } },
          { name: '最高风险', type: 'line', smooth: true, data: pts.map((p) => p.maxRisk ?? null), lineStyle: { color: C.danger, width: 1.5, type: 'dashed' }, itemStyle: { color: C.danger } },
          {
            name: '平均疲劳概率 %',
            type: 'line',
            smooth: true,
            data: pts.map((p) => (isNum(p.averageFatigueProbability) ? +(p.averageFatigueProbability * 100).toFixed(1) : null)),
            lineStyle: { color: C.teal, width: 2 },
            itemStyle: { color: C.teal }
          }
        ]
      }),
    [pts]
  )
  return (
    <Card
      title="周 / 月趋势"
      icon={<TrendingUp className="h-4 w-4" />}
      actions={
        <Tabs
          tabs={[
            { key: '7d', label: '7 天' },
            { key: '30d', label: '30 天' }
          ]}
          value={range}
          onChange={setRange}
        />
      }
    >
      {trend.error && <ErrorBox error={trend.error} onRetry={trend.reload} />}
      {trend.loading && !trend.data && <Loading />}
      {trend.data && pts.length === 0 && <Empty text="该时间范围内暂无数据" />}
      {pts.length > 0 && <EChart option={option} height={320} />}
    </Card>
  )
}
