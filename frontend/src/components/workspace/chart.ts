// Shared chart tokens — every SVG chart in the workspace draws with these so grids, axes and colours match.
export const CHART = {
  grid: '#141414',
  gridOpacity: 0.08,
  axisFill: '#141414',
  axisOpacity: 0.38,
  axisFont: 11,
  line: '#50B9AF',
  lineDeep: '#2F7F78',
  risk: '#B8625C',
  surface: '#FBFAF7',
  bandHigh: '#F7EEEB',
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
