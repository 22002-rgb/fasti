import type { Checkin, Vow } from './records'

/**
 * Days held since the last confirmed slip. A held day has a held mark and no slip.
 * Blank days add nothing and never reset the count.
 */
export function heldDays(vow: Vow, checkins: Checkin[]): number {
  const mine = checkins.filter((c) => c.vowId === vow.id && c.deletedAt === null)
  const slips = mine.filter((c) => c.state === 'slipped').map((c) => c.date)
  const lastSlip = slips.sort().at(-1) ?? ''
  const held = new Set(
    mine.filter((c) => c.state === 'held' && c.date > lastSlip).map((c) => c.date),
  )
  return held.size + (lastSlip ? 0 : vow.startCount)
}

export const checkinId = (vowId: string, date: string, time: number) => `${vowId}|${date}|${time}`
