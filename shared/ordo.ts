import { overlaps } from './layout'
import { type DayTypes, typeOn } from './daytypes'
import { type ById, withParts } from './groups'
import type { Block, Cycle, CycleItem, PlanItem, Template } from './records'
import { daysBetween, mondayOf, weekday } from './time'

export interface Plan {
  cycles: Cycle[]
  templates: Template[]
  types: DayTypes
  /** Given where what is inside a group matters. */
  tasks?: ById
}
export type Origin =
  | { kind: 'cycle'; cycleId: string; itemId: string; date: string }
  | { kind: 'type'; cycleId: string; itemId: string; date: string }

/** The id of a block that was not placed by hand says where it came from, so every device agrees on it. */
export const occurrenceId = (kind: 'c' | 't', cycleId: string, itemId: string, date: string) =>
  `${kind}:${cycleId}:${itemId}:${date}`

export function originOf(id: string): Origin | null {
  const [kind, cycleId, itemId, date] = id.split(':')
  if (!date) return null
  return { kind: kind === 'c' ? 'cycle' : 'type', cycleId, itemId, date }
}

/** Which week of the cycle a date falls in, or null outside its dates. */
export function cycleWeek(cycle: Cycle, date: string): number | null {
  if (date < cycle.startDate || date > cycle.endDate) return null
  return (daysBetween(mondayOf(cycle.startDate), mondayOf(date)) / 7) % cycle.weeks
}

/** A block set to repeat on its own had no end date. A semester pattern always had one. */
export const FOREVER = '2099-12-31'
export const isPattern = (c: Cycle) => c.endDate !== FOREVER

/** The lines that act as one: "gym every weekday" is five of them. In a pattern each stands alone. */
export const seriesOf = (cycle: Cycle, item: CycleItem): CycleItem[] =>
  isPattern(cycle) ? [item] : cycle.items.filter((i) =>
    i.startMin === item.startMin && i.lengthMin === item.lengthMin && i.label === item.label && i.until === item.until)

const toBlock = (item: PlanItem, id: string, date: string): Block => ({
  id, date, startMin: item.startMin, lengthMin: item.lengthMin, label: item.label,
  activityId: item.activityId, remind: item.remind, parts: item.parts, done: false, updatedAt: 0, deletedAt: null,
})

const runsOn = (i: CycleItem, week: number, date: string) =>
  i.week === week && i.weekday === weekday(date) &&
  (i.from === null || i.from <= date) && (i.until === null || date <= i.until)

export const typeOf = (date: string, plan: Plan): Template | null => {
  const id = typeOn(date, plan.types)
  return plan.templates.find((t) => t.id === id && t.deletedAt === null) ?? null
}

/** What a date holds before anything is changed by hand: its day type, and any older repeating blocks. */
export function occurrences(date: string, plan: Plan): Block[] {
  const type = typeOf(date, plan)
  const out = (type?.items ?? []).map((i) => toBlock(i, occurrenceId('t', type!.id, i.id, date), date))
  for (const cycle of plan.cycles) {
    const week = cycle.deletedAt === null ? cycleWeek(cycle, date) : null
    if (week === null) continue
    for (const i of cycle.items)
      if (runsOn(i, week, date)) out.push(toBlock(i, occurrenceId('c', cycle.id, i.id, date), date))
  }
  return out
}

/** A line and its day, whichever pattern put it there, so a change by hand outlives a change of pattern. */
const lineOf = (id: string) => {
  const o = originOf(id)
  return o ? `${o.itemId}:${o.date}` : id
}

/**
 * A day as it stands. A change to one date wins over its plan, and a planned block that no
 * longer fits is reported as a clash instead of overlapping or moving silently.
 */
export function resolveDay(date: string, saved: Block[], plan: Plan) {
  const blocks = saved.filter((b) => b.deletedAt === null)
  const known = new Set(saved.filter((b) => !b.void).map((b) => lineOf(b.id)))
  const clashes: Block[] = []
  for (const o of occurrences(date, plan)) {
    if (known.has(lineOf(o.id))) continue
    if (blocks.some((b) => overlaps(b, o))) clashes.push(o)
    else blocks.push(o)
  }
  const shown = plan.tasks ? blocks.map((b) => withParts(b, plan.tasks!)) : blocks
  return { blocks: shown.sort((a, b) => a.startMin - b.startMin), clashes, type: typeOf(date, plan) }
}
