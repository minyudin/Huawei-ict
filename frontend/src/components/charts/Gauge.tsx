'use client'
import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import EChart from './EChart'
import { C } from './theme'
import { isNum } from '@/lib/format'

/** Semi-circular gauge. value in [0, max]. */
export default function Gauge({
  value,
  max = 100,
  label,
  unit = '',
  color,
  height = 200,
  stops
}: {
  value: number | null | undefined
  max?: number
  label?: string
  unit?: string
  color?: string
  height?: number
  stops?: [number, string][]
}) {
  const v = isNum(value) ? value : 0
  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      series: [
        {
          type: 'gauge' as const,
          startAngle: 210,
          endAngle: -30,
          min: 0,
          max,
          radius: '96%',
          center: ['50%', '58%'],
          progress: { show: true, width: 12, roundCap: true, itemStyle: { color: color || C.lime, shadowBlur: 12, shadowColor: (color || C.lime) + '88' } },
          axisLine: {
            roundCap: true,
            lineStyle: {
              width: 12,
              color: stops
                ? stops.map(([p, c]) => [p, c + '33'] as [number, string])
                : ([[1, 'rgba(255,255,255,0.06)']] as [number, string][])
            }
          },
          pointer: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          anchor: { show: false },
          title: { show: !!label, offsetCenter: [0, '38%'], color: C.dim, fontSize: 12 },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '0%'],
            fontSize: 30,
            fontWeight: 300,
            color: '#fff',
            formatter: () => (isNum(value) ? `${max === 1 ? (v * 100).toFixed(1) : v.toFixed(0)}${unit}` : '—')
          },
          data: [{ value: v, name: label || '' }]
        }
      ]
    }),
    [v, max, label, unit, color, stops, value]
  )
  return <EChart option={option} height={height} />
}
