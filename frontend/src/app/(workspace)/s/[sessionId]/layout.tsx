'use client'
// Session views share one header (title, controls, view tabs). Opening any of them makes the session the current
// one, so the detail polling and the shared WebSocket follow it.
import { useEffect } from 'react'
import { useCurrentSession } from '@/context/SessionContext'
import SessionHeader from '@/components/workspace/SessionHeader'

export default function SessionLayout({ children, params }: { children: React.ReactNode; params: { sessionId: string } }) {
  const id = decodeURIComponent(params.sessionId)
  const { sessionId, setSessionId } = useCurrentSession()

  useEffect(() => {
    if (sessionId !== id) setSessionId(id)
  }, [id, sessionId, setSessionId])

  return (
    <>
      <SessionHeader id={id} />
      {children}
    </>
  )
}
