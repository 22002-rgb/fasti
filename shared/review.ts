import { byDue, dueOf } from './activities'
import type { Activity, Block, Checkin, Vow } from './records'

export interface Finished { label: string; times: number; minutes: number }

/**
 * Tasks finished in a week, whether through a block or by ticking the task, most time first.
 * `dayOf` gives the Fasti day of a moment.
 */
export function finishedTasks(
  activities: Activity[], blocks: Block[], from: string, to: string, dayOf: (at: number) => string,
): Finished[] {
  const known = new Map(activities.map((a) => [a.id, a]))
  const out = new Map<string, Finished>()
  for (const b of blocks) {
    if (!b.done || !b.activityId || !known.has(b.activityId) || b.date < from || b.date > to) continue
    const seen = out.get(b.activityId) ?? { label: known.get(b.activityId)!.title, times: 0, minutes: 0 }
    out.set(b.activityId, { ...seen, times: seen.times + 1, minutes: seen.minutes + b.lengthMin })
  }
  for (const a of activities) {
    if (a.doneAt === null || a.kind === 'routine' || out.has(a.id)) continue
    const day = dayOf(a.doneAt)
    if (day >= from && day <= to) out.set(a.id, { label: a.title, times: 1, minutes: 0 })
  }
  return [...out.values()].sort((a, b) => b.minutes - a.minutes || a.label.localeCompare(b.label))
}

/** To-dos, and projects due by `by`, that are not finished and have no block to come. */
export function stillOpen(activities: Activity[], ahead: Block[], by: string): Activity[] {
  const placed = new Set(ahead.filter((b) => !b.done).map((b) => b.activityId))
  return activities
    .filter((a) => a.doneAt === null && a.kind !== 'routine' && !placed.has(a.id))
    .filter((a) => (dueOf(a) !== null ? dueOf(a)! <= by : a.kind === 'task'))
    .sort(byDue)
}

/** How a habit went on each day. One slip outweighs that day's held marks. */
export function habitDays(vow: Vow, checkins: Checkin[], dates: string[]): Checkin['state'][] {
  return dates.map((date) => {
    const states = checkins.filter((c) => c.vowId === vow.id && c.date === date && c.deletedAt === null).map((c) => c.state)
    return states.includes('slipped') ? 'slipped' : states.includes('held') ? 'held' : 'blank'
  })
}
