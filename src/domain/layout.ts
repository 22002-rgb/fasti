import { DAY_END, DAY_START, SNAP } from './time'

export interface Slot {
  startMin: number
  lengthMin: number
}
export interface Range {
  from: number
  to: number
}

export const WHOLE_DAY: Range = { from: DAY_START, to: DAY_END }

export const endOf = (s: Slot) => s.startMin + s.lengthMin
export const snap = (minute: number) => Math.round(minute / SNAP) * SNAP
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)

/** Open stretches between slots, in order. */
export function gaps(slots: Slot[], range: Range = WHOLE_DAY): Range[] {
  const out: Range[] = []
  let at = range.from
  for (const s of [...slots].sort((a, b) => a.startMin - b.startMin)) {
    const until = Math.min(s.startMin, range.to)
    if (until > at) out.push({ from: at, to: until })
    at = Math.max(at, endOf(s))
  }
  if (range.to > at) out.push({ from: at, to: range.to })
  return out
}

/** Start time closest to `wanted` where the whole length fits, or null. Ties go earlier. */
export function nearestFit(
  others: Slot[],
  wanted: number,
  lengthMin: number,
  range: Range = WHOLE_DAY,
): number | null {
  let best: number | null = null
  for (const g of gaps(others, range)) {
    if (g.to - g.from < lengthMin) continue
    const start = clamp(snap(wanted), g.from, g.to - lengthMin)
    if (best === null || Math.abs(start - wanted) < Math.abs(best - wanted)) best = start
  }
  return best
}

/** Move one edge of a slot, stopping at its neighbours and at the shortest length. */
export function resize(
  others: Slot[],
  slot: Slot,
  edge: 'start' | 'end',
  wanted: number,
  range: Range = WHOLE_DAY,
): Slot {
  const end = endOf(slot)
  if (edge === 'end') {
    const limit = Math.min(
      range.to,
      ...others.filter((o) => o.startMin >= end).map((o) => o.startMin),
    )
    const newEnd = clamp(snap(wanted), slot.startMin + SNAP, limit)
    return { startMin: slot.startMin, lengthMin: newEnd - slot.startMin }
  }
  const limit = Math.max(range.from, ...others.filter((o) => endOf(o) <= slot.startMin).map(endOf))
  const startMin = clamp(snap(wanted), limit, end - SNAP)
  return { startMin, lengthMin: end - startMin }
}

export function isValidSlot(s: Slot): boolean {
  return (
    Number.isInteger(s.startMin / SNAP) &&
    Number.isInteger(s.lengthMin / SNAP) &&
    s.lengthMin >= SNAP &&
    s.startMin >= DAY_START &&
    endOf(s) <= DAY_END
  )
}

export const overlaps = (a: Slot, b: Slot) => a.startMin < endOf(b) && b.startMin < endOf(a)

/** The hours to draw: the chosen hours, stretched to the hour around anything outside them. */
export function visibleRange(hours: Range, slots: Slot[], now: number | null): Range {
  const from = Math.min(hours.from, now ?? hours.from, ...slots.map((s) => s.startMin))
  const to = Math.max(hours.to, now === null ? hours.to : now + 1, ...slots.map(endOf))
  return {
    from: Math.max(DAY_START, Math.floor(from / 60) * 60),
    to: Math.min(DAY_END, Math.ceil(to / 60) * 60),
  }
}
