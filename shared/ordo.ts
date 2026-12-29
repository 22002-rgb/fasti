import { overlaps } from './layout'
import type { Block, CalendarEvent, Cycle, CycleItem, PlanItem, Template } from './records'
import { daysBetween, mondayOf, weekday } from './time'

export interface Plan {
  cycles: Cycle[]
  templates: Template[]
  events: CalendarEvent[]
}
export type Origin =
  | { kind: 'cycle'; cycleId: string; itemId: string; date: string }
  | { kind: 'template'; cycleId: string; itemId: string; date: string }

/** A repeated block's id says where it came from, so every device agrees on it. */
export const occurrenceId = (kind: 'c' | 't', cycleId: string, itemId: string, date: string) =>
  `${kind}:${cycleId}:${itemId}:${date}`

export function originOf(id: string): Origin | null {
  const [kind, cycleId, itemId, date] = id.split(':')
  if (!date) return null
  return { kind: kind === 'c' ? 'cycle' : 'template', cycleId, itemId, date }
}

export const isHoliday = (date: string, events: CalendarEvent[]) =>
  events.some(
    (e) => e.deletedAt === null && e.kind === 'holiday' && e.startDate <= date && date <= e.endDate,
  )

/** Which week of the cycle a date falls in, or null outside its dates. */
export function cycleWeek(cycle: Cycle, date: string): number | null {
  if (date < cycle.startDate || date > cycle.endDate) return null
  return (daysBetween(mondayOf(cycle.startDate), mondayOf(date)) / 7) % cycle.weeks
}

/** A block set to repeat on its own has no end date. A semester pattern always has one. */
export const FOREVER = '2099-12-31'
export const isPattern = (c: Cycle) => c.endDate !== FOREVER

/** The lines that act as one: "gym every weekday" is five of them. In a pattern each stands alone. */
export const seriesOf = (cycle: Cycle, item: CycleItem): CycleItem[] =>
  isPattern(cycle) ? [item] : cycle.items.filter((i) =>
    i.startMin === item.startMin && i.lengthMin === item.lengthMin && i.label === item.label && i.until === item.until)

export interface Repeats {
  weeks: number
  days: number[]
  /** The last day it runs, if one was chosen. */
  until: string | null
  /** The semester pattern it belongs to, if any. */
  pattern: string | null
}
/** How a block repeats, or null if it does not. */
export function repeatsOf(block: Block, cycles: Cycle[]): Repeats | null {
  const origin = originOf(block.id)
  const cycle = cycles.find((c) => c.id === origin?.cycleId)
  const item = cycle?.items.find((i) => i.id === origin?.itemId)
  if (!cycle || !item) return null
  return {
    weeks: cycle.weeks, days: seriesOf(cycle, item).map((i) => i.weekday).sort((a, b) => a - b),
    until: item.until, pattern: isPattern(cycle) ? cycle.name : null,
  }
}

const toBlock = (item: PlanItem, id: string, date: string): Block => ({
  id, date, startMin: item.startMin, lengthMin: item.lengthMin, label: item.label,
  activityId: item.activityId, ink: item.ink, remind: item.remind, done: false, updatedAt: 0, deletedAt: null,
})

const runsOn = (i: CycleItem, week: number, date: string) =>
  i.week === week && i.weekday === weekday(date) &&
  (i.from === null || i.from <= date) && (i.until === null || date <= i.until)

/** The repeated blocks planned for a date, before any one-off changes. */
export function occurrences(date: string, plan: Plan): Block[] {
  if (isHoliday(date, plan.events)) return []
  const out: Block[] = []
  for (const cycle of plan.cycles) {
    const week = cycle.deletedAt === null ? cycleWeek(cycle, date) : null
    if (week === null) continue
    for (const i of cycle.items)
      if (runsOn(i, week, date)) out.push(toBlock(i, occurrenceId('c', cycle.id, i.id, date), date))
    const templateId = cycle.templates[`${week}-${weekday(date)}`]
    const template = plan.templates.find((t) => t.id === templateId && t.deletedAt === null)
    for (const i of template?.items ?? [])
      out.push(toBlock(i, occurrenceId('t', cycle.id, i.id, date), date))
  }
  return out
}

/**
 * A day as it stands. A change to one date wins over the cycle, and a repeated block
 * that no longer fits is reported as a clash instead of overlapping or moving silently.
 */
export function resolveDay(date: string, saved: Block[], plan: Plan) {
  const blocks = saved.filter((b) => b.deletedAt === null)
  const known = new Set(saved.filter((b) => !b.void).map((b) => b.id))
  const clashes: Block[] = []
  for (const o of occurrences(date, plan)) {
    if (known.has(o.id)) continue
    if (blocks.some((b) => overlaps(b, o))) clashes.push(o)
    else blocks.push(o)
  }
  return { blocks: blocks.sort((a, b) => a.startMin - b.startMin), clashes }
}
