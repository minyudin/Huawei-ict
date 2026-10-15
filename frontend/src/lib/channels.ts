import type { ChannelType } from './types'

/**
 * FES patch (paper Fig.S19): one mesh patch at L4–L5 with 12 monopolar electrodes (two staggered rows of 6).
 * Default grouping (same as the backend AI service): CH1–CH6 left of the spine, CH7–CH12 right.
 * Legacy sessions use LEFT / RIGHT (2 channels).
 */
export const PATCH_CHANNELS: ChannelType[] = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6', 'CH7', 'CH8', 'CH9', 'CH10', 'CH11', 'CH12']
export const LEFT_GROUP: ChannelType[] = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6']
export const RIGHT_GROUP: ChannelType[] = ['CH7', 'CH8', 'CH9', 'CH10', 'CH11', 'CH12']

export type Side = 'LEFT' | 'RIGHT'

export function sideOf(ch: string): Side | null {
  const c = ch.toUpperCase()
  if (c === 'LEFT' || (LEFT_GROUP as string[]).includes(c)) return 'LEFT'
  if (c === 'RIGHT' || (RIGHT_GROUP as string[]).includes(c)) return 'RIGHT'
  return null
}

export function sideText(side: Side | null): string {
  return side === 'LEFT' ? '左侧' : side === 'RIGHT' ? '右侧' : ''
}

/** "CH3 · 左" / "LEFT" */
export function channelLabel(ch: string): string {
  const c = ch.toUpperCase()
  if (c === 'LEFT' || c === 'RIGHT') return c
  const s = sideOf(c)
  return s ? `${c} · ${s === 'LEFT' ? '左' : '右'}` : c
}

/** Sort channel names in patch order (CH1..CH12, then LEFT, RIGHT, then anything else). */
export function orderChannels(names: Iterable<string>): string[] {
  const rank = (c: string) => {
    const m = /^CH(\d+)$/i.exec(c)
    if (m) return Number(m[1])
    if (c.toUpperCase() === 'LEFT') return 100
    if (c.toUpperCase() === 'RIGHT') return 101
    return 200
  }
  return Array.from(new Set(names)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/** True when the channel set is the multi-electrode patch layout (CHn), false for legacy LEFT/RIGHT. */
export function isPatchLayout(names: Iterable<string>): boolean {
  let n = 0
  for (const c of names) if (/^CH\d+$/i.test(c)) n++
  return n > 2
}

/** Split channels into left / right groups (unknown channels are appended to the smaller group). */
export function splitBySide(names: Iterable<string>): { left: string[]; right: string[] } {
  const left: string[] = []
  const right: string[] = []
  const other: string[] = []
  for (const c of orderChannels(names)) {
    const s = sideOf(c)
    if (s === 'LEFT') left.push(c)
    else if (s === 'RIGHT') right.push(c)
    else other.push(c)
  }
  for (const c of other) (left.length <= right.length ? left : right).push(c)
  return { left, right }
}
