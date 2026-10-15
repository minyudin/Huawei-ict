'use client'
import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import EChart from './EChart'
import { axis, base, C } from './theme'

/**
 * Stacked multi-electrode sEMG waveform (one electrode group, e.g. CH1–CH6 of the FES patch).
 * All traces share one amplitude scale so the relative activity between electrodes stays visible;
 * each trace is drawn around its own baseline and labelled with its channel name at the right edge.
 * data[channel] = [[tSec(≤0), value], ...]
 */
export default function MultiChannelWaveform({
  data,
  channels,
  color = C.lime,
  windowSeconds = 10,
  rowHeight = 46,
  unit = 'mV'
}: {
  data: Record<string, number[][] | undefined>
  channels: string[]
  color?: string
  windowSeconds?: number
  rowHeight?: number
  unit?: string
}) {
  const option = useMemo<EChartsOption>(() => {
    let peak = 0
    for (const ch of channels) {
      const d = data[ch] || []
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i][1])
        if (a > peak) peak = a
      }
    }
    const spacing = peak > 0 ? peak * 2.2 : 1
    const n = channels.length
    // dim alternate traces slightly so neighbouring electrodes are easy to tell apart
    const series = channels.map((ch, i) => {
      const offset = (n - 1 - i) * spacing
      const d = data[ch] || []
      const shifted: number[][] = new Array(d.length)
      for (let k = 0; k < d.length; k++) shifted[k] = [d[k][0], d[k][1] + offset]
      return {
        type: 'line' as const,
        name: ch,
        data: shifted,
        showSymbol: false,
        sampling: 'lttb' as const,
        lineStyle: { width: 1, color, opacity: i % 2 === 0 ? 1 : 0.72 },
        endLabel: { show: true, formatter: ch, color: C.dim, fontSize: 10, distance: 4 },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: 'rgba(255,255,255,0.05)', type: 'solid' as const },
          data: [{ yAxis: offset }]
        }
      }
    })
    const scaleText = peak > 0 ? `±${Number(peak.toPrecision(2))} ${unit}` : ''
    return base({
      grid: { left: 14, right: 52, top: 18, bottom: 24 },
      tooltip: { show: false },
      legend: { show: false },
      title: { text: scaleText, right: 52, top: 0, textStyle: { color: C.dim, fontSize: 10, fontWeight: 'normal' } },
      xAxis: axis(undefined, {
        type: 'value',
        min: -windowSeconds,
        max: 0,
        interval: windowSeconds / 5,
        axisLabel: { color: C.dim, fontSize: 10, formatter: (v: number) => `${v}s` },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }
      }) as EChartsOption['xAxis'],
      yAxis: axis(undefined, {
        type: 'value',
        min: -spacing * 0.6,
        max: (n - 1) * spacing + spacing * 0.6,
        axisLabel: { show: false },
        splitLine: { show: false },
        axisLine: { show: false }
      }) as EChartsOption['yAxis'],
      series
    })
  }, [data, channels, color, windowSeconds, unit])
  return <EChart option={option} height={Math.max(120, channels.length * rowHeight + 42)} />
}
