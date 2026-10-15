'use client'
// Thin client-only ECharts wrapper. `echarts` is loaded with a dynamic import
// inside useEffect, so it never executes during SSR.
import { useEffect, useRef } from 'react'
import type { ECharts, EChartsOption, SetOptionOpts } from 'echarts'
import clsx from 'clsx'

type EChartsModule = typeof import('echarts')
let modPromise: Promise<EChartsModule> | null = null
function loadEcharts() {
  if (!modPromise) modPromise = import('echarts')
  return modPromise
}

export interface EChartProps {
  option: EChartsOption
  height?: number | string
  className?: string
  notMerge?: boolean
  lazyUpdate?: boolean
  onClick?: (params: unknown) => void
  onReady?: (chart: ECharts) => void
}

export default function EChart({ option, height = 280, className, notMerge = false, lazyUpdate = true, onClick, onReady }: EChartProps) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)
  const latest = useRef<{ option: EChartsOption; opts: SetOptionOpts }>({ option, opts: { notMerge, lazyUpdate } })
  latest.current = { option, opts: { notMerge, lazyUpdate } }
  const clickRef = useRef(onClick)
  clickRef.current = onClick
  const readyRef = useRef(onReady)
  readyRef.current = onReady

  useEffect(() => {
    let disposed = false
    let ro: ResizeObserver | null = null
    loadEcharts().then((ec) => {
      if (disposed || !el.current) return
      const c = ec.init(el.current, undefined, { renderer: 'canvas' })
      chart.current = c
      c.setOption(latest.current.option, true)
      c.on('click', (p) => clickRef.current?.(p))
      readyRef.current?.(c)
      ro = new ResizeObserver(() => c.resize())
      ro.observe(el.current)
    })
    return () => {
      disposed = true
      ro?.disconnect()
      chart.current?.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    chart.current?.setOption(option, { notMerge, lazyUpdate })
  }, [option, notMerge, lazyUpdate])

  return <div ref={el} className={clsx('w-full', className)} style={{ height }} />
}
