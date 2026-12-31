import { byDue, dueOf } from './activities'
import { fit, insideAny } from './groups'
import type { Activity, Block } from './records'

export interface Finished { label: string; times: number; minutes: number }

/**
 * Tasks finished in a week, whether through a block or by ticking the task, most time first.
 * `dayOf` gives the Fasti day of a moment.
 */
export function finishedTasks(
  activities: Activity[], blocks: Block[], from: string, to: string, dayOf: (at: number) => string,
  /** The days each routine or project was ticked, with a block or without. */
  kept: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): Finished[] {
  const known = new Map(activities.map((a) => [a.id, a]))
  const out = new Map<string, Finished>()
  for (const b of blocks) {
    if (b.date < from || b.date > to) continue
    // Until a group is finished as a whole, what is ticked inside it counts by itself.
    const done = b.done ? [{ id: b.activityId, min: b.lengthMin }] : fit(b.parts ?? [], b.lengthMin).filter((p) => p.done)
    for (const { id, min } of done) {
      if (!id || !known.has(id)) continue
      const seen = out.get(id) ?? { label: known.get(id)!.title, times: 0, minutes: 0 }
      out.set(id, { ...seen, times: seen.times + 1, minutes: seen.minutes + min })
    }
  }
  for (const a of activities) {
    const days = [...(kept.get(a.id) ?? [])].filter((d) => from <= d && d <= to).length
    const seen = out.get(a.id)
    if (days > (seen?.times ?? 0)) out.set(a.id, { label: a.title, minutes: 0, ...seen, times: days })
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
  const placed = new Set(ahead.filter((b) => !b.done).flatMap((b) => [b.activityId, ...(b.parts ?? []).map((p) => p.id)]))
  const inside = insideAny(activities)
  return activities
    .filter((a) => a.doneAt === null && a.kind !== 'routine' && !placed.has(a.id))
    .filter((a) => (dueOf(a) !== null ? dueOf(a)! <= by : a.kind === 'task' && !inside.has(a.id)))
    .sort(byDue)
}
