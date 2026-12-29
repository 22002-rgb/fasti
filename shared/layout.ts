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

/** Something already on the day. A fixed or finished one may give up time but is never moved along. */
export interface Placed extends Slot {
  id: string
  ink?: boolean
  done?: boolean
}
export interface Moved extends Slot {
  id: string
}

/**
 * Makes the blocks after `edge` give way: each starts later and so gets shorter, and one already
 * at 15 minutes moves along. Null if there is no room left.
 */
function giveLater(after: Placed[], edge: number, limit: number): Moved[] | null {
  const out: Moved[] = []
  for (const o of [...after].sort((a, b) => a.startMin - b.startMin)) {
    if (o.startMin >= edge) break
    const lengthMin = Math.max(SNAP, endOf(o) - edge)
    if (edge + lengthMin > endOf(o) && (o.ink || o.done)) return null
    out.push({ id: o.id, startMin: edge, lengthMin })
    edge += lengthMin
  }
  return edge <= limit ? out : null
}
/** The same for the blocks before, by looking at the day in a mirror. */
function giveEarlier(before: Placed[], edge: number, limit: number): Moved[] | null {
  const mirrored = giveLater(before.map((o) => ({ ...o, startMin: -endOf(o) })), -edge, -limit)
  return mirrored && mirrored.map((o) => ({ ...o, startMin: -endOf(o) }))
}

/**
 * Moves one edge of a slot. Growing into a neighbour takes the time from it, so the two stay
 * together. Shrinking leaves open time. Always worked out from where things began, so going back
 * within one drag puts everything back.
 */
export function stretch(
  others: Placed[], slot: Slot, edge: 'start' | 'end', wanted: number, range: Range = WHOLE_DAY,
): { slot: Slot; moved: Moved[] } {
  const end = endOf(slot)
  if (edge === 'end') {
    const after = others.filter((o) => o.startMin >= end)
    for (let to = clamp(snap(wanted), slot.startMin + SNAP, range.to); to > end; to -= SNAP) {
      const moved = giveLater(after, to, range.to)
      if (moved) return { slot: { startMin: slot.startMin, lengthMin: to - slot.startMin }, moved }
    }
    const to = clamp(snap(wanted), slot.startMin + SNAP, end)
    return { slot: { startMin: slot.startMin, lengthMin: to - slot.startMin }, moved: [] }
  }
  const before = others.filter((o) => endOf(o) <= slot.startMin)
  for (let from = clamp(snap(wanted), range.from, end - SNAP); from < slot.startMin; from += SNAP) {
    const moved = giveEarlier(before, from, range.from)
    if (moved) return { slot: { startMin: from, lengthMin: end - from }, moved }
  }
  const from = clamp(snap(wanted), slot.startMin, end - SNAP)
  return { slot: { startMin: from, lengthMin: end - from }, moved: [] }
}

/**
 * Puts a slot at an exact time, where a block it only partly covers gives up that part. Null if
 * one would be covered whole or split, as then it is better to land beside it.
 */
export function squeezeIn(others: Placed[], slot: Slot): Moved[] | null {
  const out: Moved[] = []
  for (const o of others) {
    if (!overlaps(o, slot)) continue
    const before = slot.startMin - o.startMin
    const after = endOf(o) - endOf(slot)
    if (before > 0 === after > 0) return null
    out.push(before > 0
      ? { id: o.id, startMin: o.startMin, lengthMin: before }
      : { id: o.id, startMin: endOf(slot), lengthMin: after })
  }
  return out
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
