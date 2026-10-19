'use client'
// Shared header of a session's views (/s/[id], /report, /analysis, /replay): protocol + short id, start /
// elapsed / source, controls by status, and the view tabs. Controls and tabs are hidden when printing.
import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { api, errMsg } from '@/lib/api'
import { useCurrentSession } from '@/context/SessionContext'
import { duration } from '@/lib/format'
import { Button, ErrorState, PageHeading, StatusText, riskLevelOf } from './ui'
import BodyFigure from './BodyFigure'
import { sessionName, shortId, timeOf, useWorkspace } from './context'

const SOURCE_LABEL: Record<string, string> = { SIMULATION: '仿真', DEVICE: '设备采集', FILE_IMPORT: '文件导入', REPLAY: '回放' }

export default function SessionHeader({ id }: { id: string }) {
  const pathname = usePathname() || ''
  const { sessionId, session: current, refreshSession } = useCurrentSession()
  const { bumpSessions } = useWorkspace()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const session = sessionId === id && current?.sessionId === id ? current : null

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setErr(null)
    try {
      await fn()
      await refreshSession()
      bumpSessions()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const finish = () =>
    act('finish', async () => {
      if (session?.sourceType === 'SIMULATION') await api.sessions.stopSimulation(id).catch(() => undefined)
      return api.sessions.finish(id)
    })

  const base = `/s/${id}`
  const tabs = [
    { label: '实时', href: base, active: pathname === base },
    { label: '分析', href: `${base}/analysis`, active: pathname.startsWith(`${base}/analysis`) },
    { label: '报告', href: `${base}/report`, active: pathname.startsWith(`${base}/report`) },
    { label: '回放', href: `${base}/replay`, active: pathname.startsWith(`${base}/replay`) }
  ]

  const controls = session && (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <StatusText status={session.status} />
      {session.status === 'CREATED' && (
        <Button disabled={!!busy} onClick={() => void act('start', () => api.sessions.start(id))}>开始</Button>
      )}
      {session.status === 'RUNNING' && (
        <>
          <Button variant="secondary" disabled={!!busy} onClick={() => void act('pause', () => api.sessions.pause(id))}>暂停</Button>
          <Button variant="secondary" disabled={!!busy} onClick={() => void finish()}>结束</Button>
        </>
      )}
      {session.status === 'PAUSED' && (
        <>
          <Button disabled={!!busy} onClick={() => void act('resume', () => api.sessions.resume(id))}>继续</Button>
          <Button variant="secondary" disabled={!!busy} onClick={() => void finish()}>结束</Button>
        </>
      )}
    </div>
  )

  return (
    <>
      <PageHeading
        title={
          <span className="flex items-center gap-3">
            {session && (
              <span
                aria-hidden
                className={clsx(
                  'flex h-11 w-11 shrink-0 items-end justify-center overflow-hidden rounded-full',
                  { LOW: 'bg-[#E3F1EE]', MEDIUM: 'bg-[#CFEBE5]', HIGH: 'bg-[#F3DDDA]' }[riskLevelOf(session.latestRiskLevel ?? null, session.latestRiskScore) ?? 'LOW']
                )}
              >
                <BodyFigure level={riskLevelOf(session.latestRiskLevel ?? null, session.latestRiskScore)} live={session.status === 'RUNNING'} className="!h-[52px] !w-auto translate-y-[6px]" />
              </span>
            )}
            <span>
            {session ? sessionName(session) : '监测会话'}
            <span className="ml-3 text-[19px] font-normal tabular-nums text-ink/35">{shortId(id)}</span>
            </span>
          </span>
        }
        subtitle={
          session
            ? `${timeOf(session.startTime || session.createdAt)} 开始 · ${session.status === 'RUNNING' ? '已进行' : '时长'} ${duration(session.durationSeconds)}${session.plannedDurationSeconds ? ` / 计划 ${duration(session.plannedDurationSeconds)}` : ''} · ${SOURCE_LABEL[session.sourceType ?? ''] ?? '—'}`
            : undefined
        }
        actions={controls}
      />
      {err && (
        <div className="-mt-6 mb-6 print:hidden">
          <ErrorState message={err} />
        </div>
      )}
      <nav data-reveal className="mb-12 flex items-center gap-7 text-[14px] print:hidden">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className={clsx('relative -mb-px pb-3 transition-colors', t.active ? 'font-medium text-ink' : 'text-ink/45 hover:text-ink')}
          >
            {t.label}
            {t.active && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-ink" />}
          </Link>
        ))}
      </nav>
    </>
  )
}
