// Shared ECharts styling for the dark console theme.
import type { EChartsOption } from 'echarts'

export const C = {
  lime: '#a6db50',
  teal: '#50b9af',
  tealSoft: '#94d4c6',
  warn: '#f5b841',
  danger: '#ff5c6c',
  sky: '#6aa9ff',
  violet: '#b48cff',
  text: '#b9c6c9',
  dim: '#7d8b90',
  grid: 'rgba(255,255,255,0.06)',
  axis: 'rgba(255,255,255,0.14)'
}

export const PALETTE = [C.lime, C.teal, C.sky, C.warn, C.violet, C.danger, C.tealSoft]

export const tooltip = {
  trigger: 'axis' as const,
  backgroundColor: 'rgba(11,18,20,0.95)',
  borderColor: 'rgba(255,255,255,0.1)',
  textStyle: { color: '#e6eef0', fontSize: 12 },
  axisPointer: { lineStyle: { color: 'rgba(255,255,255,0.2)' } }
}

export function axis(name?: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    nameTextStyle: { color: C.dim, fontSize: 11 },
    axisLine: { lineStyle: { color: C.axis } },
    axisTick: { show: false },
    axisLabel: { color: C.dim, fontSize: 11 },
    splitLine: { lineStyle: { color: C.grid } },
    ...extra
  }
}

export function base(extra: EChartsOption = {}): EChartsOption {
  return {
    backgroundColor: 'transparent',
    color: PALETTE,
    textStyle: { fontFamily: 'HarmonyOS Sans SC, PingFang SC, Microsoft YaHei, sans-serif' },
    grid: { left: 48, right: 20, top: 28, bottom: 32, containLabel: false },
    legend: { textStyle: { color: C.text, fontSize: 11 }, icon: 'roundRect', itemWidth: 10, itemHeight: 4, top: 0, right: 0 },
    tooltip,
    animation: false,
    ...extra
  }
}
