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
