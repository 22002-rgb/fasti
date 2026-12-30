import type { Checkin, Vow } from './records'

/**
 * How days were counted when something was asked about several times a day: days held since the
 * last confirmed slip, with blank days making no difference. Used once, to carry the count over.
 */
export function heldDays(vow: Vow, checkins: Checkin[]): number {
  const mine = checkins.filter((c) => c.vowId === vow.id && c.deletedAt === null)
  const lastSlip = mine.filter((c) => c.state === 'slipped').map((c) => c.date).sort().at(-1) ?? ''
  const held = new Set(mine.filter((c) => c.state === 'held' && c.date > lastSlip).map((c) => c.date))
  return held.size + (lastSlip ? 0 : vow.startCount)
}
