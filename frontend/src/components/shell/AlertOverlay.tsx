'use client'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { BellRing, X } from 'lucide-react'
import { api, asList, errMsg } from '@/lib/api'
import type { Intervention } from '@/lib/types'
import { useLive } from '@/context/SessionContext'
import { useToast } from '@/context/ToastContext'
import { riskColor, timeOnly } from '@/lib/format'
import type { LiveAlert } from '@/hooks/useSessionSocket'
import { Spinner } from '@/components/ui'

const OPEN_STATUSES = ['SUGGESTED', 'PENDING', 'CREATED', 'NEW']

function AlertCard({ a, onClose }: { a: LiveAlert; onClose: () => void }) {
  const router = useRouter()
  const { success, error } = useToast()
  const [interventionId, setIid] = useState<string | null>(a.interventionId ?? null)
  const [busy, setBusy] = useState(false)
  const color = riskColor(a.level === 'HIGH' || a.level === 'MEDIUM' || a.level === 'LOW' ? a.level : 'HIGH')

  // If ALERT does not carry an interventionId, look up the newest open suggestion.
  useEffect(() => {
    if (interventionId || !a.sessionId) return
    let alive = true
    const look = async () => {
      try {
        const list = asList<Intervention>(await api.sessions.interventions(a.sessionId))
        const open = list
          .filter((i) => OPEN_STATUSES.includes(String(i.status).toUpperCase()))
          .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))[0]
        if (alive && open) setIid(open.interventionId)
      } catch {
        /* no intervention available */
      }
    }
    void look()
    const t = window.setTimeout(look, 2500) // risk engine may create it slightly after the alert
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [a.sessionId, interventionId])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 60, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 60 }}
      className="pointer-events-auto w-[360px] overflow-hidden rounded-2xl border bg-panel-2/95 shadow-2xl backdrop-blur"
      style={{ borderColor: color + '88', boxShadow: `0 0 40px ${color}33` }}
    >
      <div className="h-1 w-full animate-pulse" style={{ background: color }} />
      <div className="flex gap-3 p-4">
        <BellRing className="mt-0.5 h-5 w-5 shrink-0" style={{ color }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-white">{a.title || '风险预警'}</div>
            <button className="text-dim hover:text-white" onClick={onClose} aria-label="关闭">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-1 text-sm text-soft">{a.message}</div>
          <div className="mt-1 text-[11px] text-dim">
            {a.code} · {timeOnly(a.t)} · Session #{a.sessionId}
          </div>
          <div className="mt-3 flex gap-2">
            {interventionId && (
              <button
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await api.interventions.start(interventionId)
                    success('已开始干预，完成后可在干预反馈中心查看前后对比')
                    onClose()
                    router.push('/intervention')
                  } catch (e) {
                    error(errMsg(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy && <Spinner className="h-3 w-3" />}开始干预
              </button>
            )}
            <button className="btn btn-sm" onClick={() => { onClose(); router.push('/risk') }}>
              查看风险
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

export default function AlertOverlay() {
  const live = useLive()
  const alerts = live.alerts.slice(-3)
  return (
    <div className="pointer-events-none fixed right-4 top-20 z-[70] flex flex-col gap-3 print:hidden">
      <AnimatePresence>
        {alerts.map((a) => (
          <AlertCard key={a.id} a={a} onClose={() => live.dismissAlert(a.id)} />
        ))}
      </AnimatePresence>
    </div>
  )
}
