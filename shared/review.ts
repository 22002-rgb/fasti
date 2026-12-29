import type { Activity, Block, Checkin, Tab, Vow } from './records'

export interface Finished { label: string; times: number }

const mustIds = (activities: Activity[], tabs: Tab[]) => {
  const must = new Set(tabs.filter((t) => t.must).map((t) => t.id))
  return new Set(activities.filter((a) => must.has(a.tabId)).map((a) => a.id))
}

/**
 * Musts finished in a week, whether through a block or by ticking the to-do.
 * `dayOf` gives the Fasti day of a moment.
 */
export function mustsDone(
  activities: Activity[], tabs: Tab[], blocks: Block[], from: string, to: string, dayOf: (at: number) => string,
): Finished[] {
  const must = mustIds(activities, tabs)
  const counts = new Map<string, Finished>()
  for (const b of blocks) {
    if (!b.done || !b.activityId || !must.has(b.activityId) || b.date < from || b.date > to) continue
    const seen = counts.get(b.activityId)
    counts.set(b.activityId, { label: b.label, times: (seen?.times ?? 0) + 1 })
  }
  for (const a of activities) {
    if (!must.has(a.id) || a.doneAt === null || counts.has(a.id)) continue
    const day = dayOf(a.doneAt)
    if (day >= from && day <= to) counts.set(a.id, { label: a.title, times: 1 })
  }
  return [...counts.values()].sort((a, b) => a.label.localeCompare(b.label))
}

/** Must tasks, and anything due by `by`, that are not finished and have no block to come. */
export function stillOpen(activities: Activity[], tabs: Tab[], ahead: Block[], by: string): Activity[] {
  const must = mustIds(activities, tabs)
  const placed = new Set(ahead.filter((b) => !b.done).map((b) => b.activityId))
  return activities
    .filter((a) => a.doneAt === null && !placed.has(a.id))
    .filter((a) => (a.dueDate !== null ? a.dueDate <= by : a.kind === 'task' && must.has(a.id)))
    .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || a.title.localeCompare(b.title))
}

/** How a habit went on each day. One slip outweighs that day's held marks. */
export function habitDays(vow: Vow, checkins: Checkin[], dates: string[]): Checkin['state'][] {
  return dates.map((date) => {
    const states = checkins.filter((c) => c.vowId === vow.id && c.date === date && c.deletedAt === null).map((c) => c.state)
    return states.includes('slipped') ? 'slipped' : states.includes('held') ? 'held' : 'blank'
  })
}
