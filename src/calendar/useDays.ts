import { useLiveQuery } from 'dexie-react-hooks'
import { byDue, dueOf } from '../../shared/activities'
import { resolveDay } from '../../shared/ordo'
import type { Activity, Block, CalendarEvent, Campaign, Template } from '../../shared/records'
import { addDays, formatDate } from '../../shared/time'
import { db } from '../data/db'
import { loadPlan } from '../data/store'

/** Everything that belongs to a date, whichever screen it came from. */
export interface Day {
  date: string
  blocks: Block[]
  /** Repeated blocks that no longer fit. */
  clashes: Block[]
  /** What type of day it is, if any. */
  type: Template | null
  events: CalendarEvent[]
  campaigns: Campaign[]
  due: Activity[]
}
const NONE: Day[] = []

export function useDays(from: string, to: string): Day[] {
  return useLiveQuery(async () => {
    const [rows, plan, campaigns, activities] = await Promise.all([
      db.blocks.where('date').between(from, to, true, true).toArray(), loadPlan(),
      db.campaigns.toArray(), db.activities.toArray(),
    ])
    const byDate = Map.groupBy(rows, (b) => b.date)
    const due = Map.groupBy(activities.filter((a) => a.deletedAt === null && a.doneAt === null), dueOf)
    const days: Day[] = []
    for (let date = from; date <= to; date = addDays(date, 1))
      days.push({
        date,
        ...resolveDay(date, byDate.get(date) ?? [], plan),
        events: plan.events
          .filter((e) => e.deletedAt === null && e.startDate <= date && date <= e.endDate)
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
        campaigns: campaigns.filter((c) => c.deletedAt === null && c.status === 'active' && c.deadline === date),
        due: (due.get(date) ?? []).sort(byDue),
      })
    return days
  }, [from, to]) ?? NONE
}

export const onHoliday = (d: Day) => d.events.some((e) => e.kind === 'holiday')

/** A day in words, for screen readers and tooltips. */
export const about = (d: Day) =>
  [
    ...(d.type ? [d.type.name] : []), ...d.events.map((e) => e.title), ...d.campaigns.map((c) => `${c.title} deadline`), ...d.due.map((a) => `${a.title} due`),
    d.blocks.length ? `${d.blocks.length} ${d.blocks.length === 1 ? 'block' : 'blocks'}` : '',
  ].filter(Boolean).join(', ')
export const named = (d: Day) => [formatDate(d.date), about(d)].filter(Boolean).join(': ')
