'use client'
// The classic per-session report page is now the session's 报告 view — keep old links working.
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { LoadingState } from '@/components/workspace/ui'

export default function LegacySessionReport({ params }: { params: { sessionId: string } }) {
  const router = useRouter()
  useEffect(() => {
    router.replace(`/s/${params.sessionId}/report`)
  }, [router, params.sessionId])
  return <LoadingState text="正在打开报告…" />
}
