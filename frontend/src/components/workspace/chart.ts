import { C } from './palette'

// Shared chart tokens — every SVG chart in the workspace draws with these so grids, axes and colours match.
export const CHART = {
  grid: C.ink,
  gridOpacity: 0.08,
  axisFill: C.ink,
  axisOpacity: 0.38,
  axisFont: 11,
  line: C.teal,
  lineDeep: C.teal700,
  risk: C.risk,
  surface: C.g50,
  bandHigh: C.risk50,
  bandMid: '#F0F6F3'
} as const

/** Brand colour ramp for heat maps: cream → mint → teal → deep teal → coral (high energy). */
export const RAMP: [number, number, number][] = [
  [251, 250, 247],
  [207, 235, 229],
  [80, 185, 175],
  [47, 127, 120],
  [184, 98, 92]
]
