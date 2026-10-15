'use client'
import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import EChart from './EChart'
import { axis, base, C } from './theme'

/** Scrolling sEMG waveform; data = [[tSec(≤0), value], ...]. */
export default function WaveformChart({
  data,
  color = C.lime,
  name,
  windowSeconds = 10,
  height = 180,
  unit = 'mV'
}: {
  data: number[][] | undefined
  color?: string
  name: string
  windowSeconds?: number
  height?: number
  unit?: string
}) {
  const option = useMemo<EChartsOption>(() => {
    let peak = 0
    const d = data || []
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i][1])
      if (a > peak) peak = a
    }
    const lim = peak > 0 ? Number((peak * 1.15).toPrecision(2)) : 1
    return base({
      grid: { left: 52, right: 14, top: 14, bottom: 24 },
      tooltip: { show: false },
      legend: { show: false },
      xAxis: axis(undefined, {
        type: 'value',
        min: -windowSeconds,
        max: 0,
        interval: windowSeconds / 5,
        axisLabel: { color: C.dim, fontSize: 10, formatter: (v: number) => `${v}s` },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }
      }) as EChartsOption['xAxis'],
      yAxis: axis(unit, {
        type: 'value',
        min: -lim,
        max: lim,
        splitNumber: 2,
        axisLabel: { color: C.dim, fontSize: 10, formatter: (v: number) => (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(0) : String(Number(v.toPrecision(2)))) }
      }) as EChartsOption['yAxis'],
      series: [
        {
          type: 'line',
          name,
          data: d,
          showSymbol: false,
          sampling: 'lttb',
          lineStyle: { width: 1, color },
          areaStyle: { color: color + '10' }
        }
      ]
    })
  }, [data, color, name, windowSeconds, unit])
  return <EChart option={option} height={height} />
}
