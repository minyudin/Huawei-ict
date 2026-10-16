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

// Module-level stale-while-revalidate cache: revisiting a page renders the last response at once and refreshes
// it in the background. Keyed by the fetcher's source plus its deps; cleared on login / logout.
const cache = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()

export function clearApiCache() {
  cache.clear()
  inflight.clear()
}

function keyOf(fetcher: () => unknown, deps: unknown[], key?: string) {
  if (key) return key
  try {
    return `${fetcher.toString()}|${JSON.stringify(deps)}`
  } catch {
    return null
  }
}

/**
 * Minimal data hook. `fetcher` returning `null` skips the request (e.g. no
 * session selected). `interval` (ms) enables polling while mounted.
 * `cache: false` opts out of the shared cache.
 */
export function useApi<T>(
  fetcher: () => Promise<T> | null,
  deps: unknown[],
  opts: { interval?: number; keepPrevious?: boolean; cache?: boolean; key?: string } = {}
): ApiState<T> {
  const useCache = opts.cache !== false
  const k = useCache ? keyOf(fetcher, deps, opts.key) : null
  const keyRef = useRef(k)
  keyRef.current = k
  const [data, setDataState] = useState<T | undefined>(() => (k && cache.has(k) ? (cache.get(k) as T) : undefined))
  const [error, setError] = useState<ApiError | Error | null>(null)
  const [loading, setLoading] = useState(false)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const seq = useRef(0)

  const setData = useCallback((d: T | undefined) => {
    const ck = keyRef.current
    if (ck) {
      if (d === undefined) cache.delete(ck)
      else cache.set(ck, d)
    }
    setDataState(d)
  }, [])

  const run = useCallback(async (silent = false) => {
    const ck = keyRef.current
    let p: Promise<T> | null
    if (ck && inflight.has(ck)) p = inflight.get(ck) as Promise<T>
    else {
      p = fetcherRef.current()
      if (p && ck) {
        const shared = p
        inflight.set(ck, shared)
        void shared.then(
          () => inflight.get(ck) === shared && inflight.delete(ck),
          () => inflight.get(ck) === shared && inflight.delete(ck)
        )
      }
    }
    const my = ++seq.current
    if (!p) {
      setLoading(false)
      return
    }
    if (!silent) setLoading(true)
    try {
      const d = await p
      if (ck) cache.set(ck, d)
      if (my !== seq.current) return
      setDataState(d)
      setError(null)
    } catch (e) {
      if (my !== seq.current) return
      setError(e as Error)
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const ck = keyRef.current
    const hit = ck !== null && cache.has(ck)
    if (hit) setDataState(cache.get(ck!) as T)
    else if (!opts.keepPrevious) setDataState(undefined)
    setError(null)
    void run(hit)
    if (!opts.interval) return
    const id = window.setInterval(() => void run(true), opts.interval)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, opts.interval])

  const reload = useCallback(() => {
    const ck = keyRef.current
    if (ck) inflight.delete(ck)
    return run(true)
  }, [run])
  return { data, error, loading, reload, setData }
}
