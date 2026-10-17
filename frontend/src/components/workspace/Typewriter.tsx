'use client'
// Reveals a finished answer character by character, ChatGPT-style. Answers arrive whole (no streaming), so the
// pace adapts to length: short replies type out naturally, long ones still finish in about four seconds.
import { useEffect, useState, type ReactNode } from 'react'

const TICK_MS = 18
const MAX_TICKS = 220

export default function Typewriter({
  text,
  animate = true,
  className,
  onTick,
  after
}: {
  text: string
  animate?: boolean
  className?: string
  onTick?: () => void
  after?: ReactNode
}) {
  const [n, setN] = useState(animate ? 0 : text.length)

  useEffect(() => {
    if (!animate) {
      setN(text.length)
      return
    }
    setN(0)
    const step = Math.max(1, Math.ceil(text.length / MAX_TICKS))
    const t = setInterval(() => {
      setN((c) => {
        const next = Math.min(text.length, c + step)
        if (next >= text.length) clearInterval(t)
        return next
      })
    }, TICK_MS)
    return () => clearInterval(t)
  }, [text, animate])

  useEffect(() => {
    onTick?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n])

  const typing = n < text.length
  return (
    <>
      <p className={className}>
        {text.slice(0, n)}
        {typing && <span aria-hidden className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse-dot bg-teal print:hidden" />}
      </p>
      {!typing && after}
    </>
  )
}

const GENERATED_BY: Record<string, string> = {
  HUAWEI_LLM: '华为云盘古',
  RETRIEVAL_TEMPLATE: '知识库检索',
  TEMPLATE: '规则模板',
  MAXKB: 'MaxKB'
}

export function generatedByLabel(v?: string | null): string | undefined {
  return v ? GENERATED_BY[v] || v : undefined
}
