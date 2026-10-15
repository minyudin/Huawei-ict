'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '@/lib/api'

export interface ApiState<T> {
  data: T | undefined
  error: ApiError | Error | null
  loading: boolean
  reload: () => Promise<void>
  setData: (d: T | undefined) => void
}

/**
 * Minimal data hook. `fetcher` returning `null` skips the request (e.g. no
 * session selected). `interval` (ms) enables polling while mounted.
 */
export function useApi<T>(
  fetcher: () => Promise<T> | null,
  deps: unknown[],
  opts: { interval?: number; keepPrevious?: boolean } = {}
): ApiState<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiError | Error | null>(null)
  const [loading, setLoading] = useState(false)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const seq = useRef(0)

  const run = useCallback(async (silent = false) => {
    const p = fetcherRef.current()
    const my = ++seq.current
    if (!p) {
      setLoading(false)
      return
    }
    if (!silent) setLoading(true)
    try {
      const d = await p
      if (my !== seq.current) return
      setData(d)
      setError(null)
    } catch (e) {
      if (my !== seq.current) return
      setError(e as Error)
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!opts.keepPrevious) setData(undefined)
    setError(null)
    void run(false)
    if (!opts.interval) return
    const id = window.setInterval(() => void run(true), opts.interval)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, opts.interval])

  const reload = useCallback(() => run(true), [run])
  return { data, error, loading, reload, setData }
}
