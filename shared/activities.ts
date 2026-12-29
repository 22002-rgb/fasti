import { endOf } from './layout'
import type { Activity, Block, Tab } from './records'
import { addDays } from './time'

/**
 * Must items still wanting a place today, most urgent first: by due date, then undated.
 * An item drops out while it has a block ahead or is done, and returns if its block passes unfinished.
 */
export function mustToday(
  activities: Activity[], tabs: Tab[], blocks: Block[], date: string, now: number,
): Activity[] {
  const must = new Set(tabs.filter((t) => t.must).map((t) => t.id))
  const handled = new Set(
    blocks.filter((b) => b.done || endOf(b) > now).map((b) => b.activityId),
  )
  const soon = addDays(date, 7)
  return activities
    .filter((a) => must.has(a.tabId) && a.doneAt === null && !handled.has(a.id))
    .filter((a) => a.dueDate === null || a.dueDate <= soon)
    .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || a.title.localeCompare(b.title))
}

export interface TodoGroups {
  /** What should come next: anything due by today, then Musts wanting a place. */
  next: Activity[]
  anytime: Activity[]
  /** Already has a time ahead on this day, or is a routine done today. */
  planned: { activity: Activity; block: Block }[]
}

/** The list beside the day. Things due more than a week away wait in Tasks. */
export function todoGroups(
  activities: Activity[], tabs: Tab[], blocks: Block[], date: string, now: number,
): TodoGroups {
  const live = activities.filter((a) => a.doneAt === null)
  const byActivity = new Map<string, Block>()
  for (const b of blocks)
    if (b.activityId && (b.done || endOf(b) > now)) byActivity.set(b.activityId, b)
  const planned = live
    .filter((a) => byActivity.has(a.id))
    .map((activity) => ({ activity, block: byActivity.get(activity.id)! }))
    .sort((a, b) => a.block.startMin - b.block.startMin)
  const free = live.filter((a) => !byActivity.has(a.id))
  const must = new Set(mustToday(activities, tabs, blocks, date, now).map((a) => a.id))
  const order = new Map(tabs.map((t) => [t.id, t.order]))
  const next = free.filter((a) => must.has(a.id) || (a.dueDate !== null && a.dueDate <= date)).sort(byDue)
  const soon = addDays(date, 7)
  const anytime = free
    .filter((a) => !next.includes(a) && (a.dueDate === null || a.dueDate <= soon))
    .sort((a, b) =>
      (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') ||
      (order.get(a.tabId) ?? 0) - (order.get(b.tabId) ?? 0) || a.title.localeCompare(b.title))
  return { next, anytime, planned }
}

export const byDue = (a: Activity, b: Activity) =>
  (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || a.title.localeCompare(b.title)
