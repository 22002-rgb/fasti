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

/** The latest check-in time already reached, with the habits still blank at it. */
export function dueCheckin(vows: Vow[], checkins: Checkin[], date: string, minute: number) {
  const active = vows.filter((v) => v.active && v.deletedAt === null)
  const time = Math.max(...active.flatMap((v) => v.times).filter((t) => t <= minute))
  if (!Number.isFinite(time)) return null
  const answered = new Set(
    checkins.filter((c) => c.deletedAt === null && c.state !== 'blank').map((c) => c.id),
  )
  const due = active.filter((v) => v.times.includes(time) && !answered.has(checkinId(v.id, date, time)))
  return due.length ? { time, vows: due } : null
}
