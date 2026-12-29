import { gaps, nearestFit, overlaps, type Slot } from '../../shared/layout'
import { cycleWeek, FOREVER, occurrenceId, originOf, seriesOf } from '../../shared/ordo'
import type { Activity, Block, Campaign, Cycle, CycleItem, PlanItem } from '../../shared/records'
import { addDays, DAY_END, dayLabel, daysBetween, formatTime, shortDate, SNAP, weekday } from '../../shared/time'
import { db } from './db'
import { blocksOn, change, type Tx } from './store'

export type BlockFields = Omit<Block, 'id' | 'updatedAt' | 'deletedAt'>

export const addBlock = (fields: BlockFields) =>
  change(`Added ${fields.label}`, fields.date, async (tx) => {
    // Repeated blocks are not saved rows, so check against the day as shown.
    if ((await blocksOn(fields.date)).some((b) => overlaps(b, fields)))
      throw new Error('Another block is already there.')
    await tx.add('blocks', fields)
  })

const fieldsOf = ({ date, startMin, lengthMin, label, activityId, ink, remind, done }: Block): BlockFields =>
  ({ date, startMin, lengthMin, label, activityId, ink, remind, done })

const isSaved = async (id: string) => (await db.blocks.get(id))?.deletedAt === null

/** Changes one block. A repeated block becomes a one-off for its date as it is changed. */
async function patchBlock(tx: Tx, block: Block, fields: Partial<BlockFields>) {
  if (await isSaved(block.id)) return tx.patch('blocks', block.id, fields)
  const next = { ...fieldsOf(block), ...fields }
  if (JSON.stringify(next) !== JSON.stringify(fieldsOf(block)))
    await tx.put('blocks', block.id, next)
}

export const changeBlock = (block: Block, fields: Partial<BlockFields>, verb: string) =>
  change(`${verb} ${fields.label ?? block.label}`, block.date, async (tx) => {
    const others = (await blocksOn(block.date)).filter((b) => b.id !== block.id)
    if (others.some((o) => overlaps(o, { ...block, ...fields })))
      throw new Error('Another block is already there.')
    await patchBlock(tx, block, fields)
  })

export const deleteBlock = (block: Block) =>
  change(`Deleted ${block.label}`, block.date, async (tx) => {
    if (!(await isSaved(block.id))) await tx.put('blocks', block.id, fieldsOf(block))
    await tx.remove('blocks', block.id)
  })

/** Finishing a task's block finishes the task, and reopening it brings the task back. */
export const setDone = (block: Block, done: boolean) =>
  change(`${done ? 'Finished' : 'Reopened'} ${block.label}`, block.date, async (tx) => {
    await patchBlock(tx, block, { done })
    const activity = block.activityId ? await db.activities.get(block.activityId) : undefined
    if (activity?.kind === 'task')
      await tx.patch('activities', activity.id, { doneAt: done ? Date.now() : null })
  })

export const blockFrom = (a: Activity, date: string, startMin: number, lengthMin: number): BlockFields =>
  ({ date, startMin, lengthMin, label: a.title, activityId: a.id, ink: false, done: false })

/** Puts an activity in the earliest gap that fits, looking through the days in order. */
export async function placeEarliest(a: Activity, dates: string[], now: { date: string; minute: number }, dayFrom: number) {
  let when = ''
  const step = await change(`Added ${a.title}`, dates[0], async (tx) => {
    for (const date of dates) {
      const from = date === now.date ? Math.ceil(now.minute / SNAP) * SNAP : dayFrom
      const gap = gaps(await blocksOn(date), { from, to: DAY_END }).find((g) => g.to - g.from >= a.defaultLength)
      if (!gap) continue
      when = `${dayLabel(date, now.date)}, ${formatTime(gap.from)}`
      return tx.add('blocks', blockFrom(a, date, gap.from, a.defaultLength))
    }
    throw new Error(`No gap long enough for ${a.title}.`)
  })
  if (step) step.message += `: ${when}`
  return step
}

/** Copies a day template onto a date. Items slide to the nearest gap if their time is taken. */
export async function applyTemplate(name: string, items: PlanItem[], date: string) {
  let skipped = 0
  const step = await change(`Applied ${name}`, date, async (tx) => {
    const day: { startMin: number; lengthMin: number }[] = await blocksOn(date)
    for (const i of [...items].sort((a, b) => a.startMin - b.startMin)) {
      const start = nearestFit(day, i.startMin, i.lengthMin)
      if (start === null) {
        skipped++
        continue
      }
      const { startMin: _, id: __, ...rest } = i
      await tx.add('blocks', { ...rest, startMin: start, date, done: false })
      day.push({ startMin: start, lengthMin: i.lengthMin })
    }
  })
  if (step && skipped) step.message += `, but ${skipped} did not fit`
  return step
}

/** A repeated block takes a new id when it changes day, as its old one says which day it was planned for. */
export const idAfterMove = (block: Block, date: string) =>
  originOf(block.id) && date !== block.date ? crypto.randomUUID() : block.id

/** Moves a block to another day, or within its own. A repeated one leaves a gap where it was planned. */
export const moveBlock = (block: Block, to: Slot & { date: string }, id: string, today: string) =>
  change(`Moved ${block.label} to ${dayLabel(to.date, today)}, ${formatTime(to.startMin)}`, block.date, async (tx) => {
    const { date, startMin, lengthMin } = to
    const others = (await blocksOn(date)).filter((b) => b.id !== block.id)
    if (others.some((o) => overlaps(o, to))) throw new Error('Another block is already there.')
    if (id === block.id) return patchBlock(tx, block, { date, startMin, lengthMin })
    if (!(await isSaved(block.id))) await tx.put('blocks', block.id, fieldsOf(block))
    await tx.remove('blocks', block.id)
    await tx.add('blocks', { ...fieldsOf(block), date, startMin, lengthMin }, id)
  })

/** One-off changes to a repeating line, from a date on, with the date each was planned for. */
async function oneOffs(cycleId: string, itemId: string, from: string) {
  const prefix = occurrenceId('c', cycleId, itemId, '')
  const rows = await db.blocks
    .filter((b) => !b.void && b.id.startsWith(prefix) && b.id.slice(prefix.length) >= from)
    .toArray()
  return rows.map((row) => ({ row, date: row.id.slice(prefix.length), live: row.deletedAt === null }))
}

/**
 * Carries a one-off change of a repeated block forward to every later date.
 * `movedTo` is the block's new id if it went to another day.
 */
export const applyFromNow = (id: string, removed: boolean, movedTo?: string) => {
  const origin = originOf(id)!
  return change(removed ? 'Deleted from now on' : 'Changed from now on', origin.date, async (tx) => {
    const row = await db.blocks.get(movedTo ?? id)
    const cycle = await db.cycles.get(origin.cycleId)
    if (!row || !cycle) return
    const fields = {
      startMin: row.startMin, lengthMin: row.lengthMin, label: row.label,
      ink: row.ink, activityId: row.activityId, remind: row.remind,
    }
    if (origin.kind === 'template') {
      const template = (await db.templates.toArray()).find((t) => t.items.some((i) => i.id === origin.itemId))
      if (!template) return
      await tx.patch('templates', template.id, {
        items: removed
          ? template.items.filter((i) => i.id !== origin.itemId)
          : template.items.map((i) => (i.id === origin.itemId ? { ...i, ...fields } : i)),
      })
      return
    }
    const item = cycle.items.find((i) => i.id === origin.itemId)
    if (!item) return
    const added: CycleItem[] = []
    // A new time is for the whole series. A new day is only for the weekday that moved.
    const series = movedTo ? [item] : seriesOf(cycle, item)
    if (movedTo) {
      const week = cycleWeek(cycle, row.date)
      if (week === null) throw new Error(`${cycle.name} does not run on that day.`)
      const next = { ...item, ...fields, id: crypto.randomUUID(), week, weekday: weekday(row.date), from: row.date }
      added.push(next)
      const shift = daysBetween(origin.date, row.date)
      for (const o of await oneOffs(cycle.id, item.id, addDays(origin.date, 1))) {
        // Finished ones stay as they happened. Skipped ones stay skipped on the new day.
        if (o.live && !o.row.done) await tx.remove('blocks', o.row.id)
        if (o.live) continue
        const nextId = occurrenceId('c', cycle.id, next.id, addDays(o.date, shift))
        await tx.put('blocks', nextId, { ...fieldsOf(o.row), date: addDays(o.date, shift) })
        await tx.remove('blocks', nextId)
      }
      await tx.remove('blocks', row.id)
      if (row.done) await tx.put('blocks', occurrenceId('c', cycle.id, next.id, row.date), fieldsOf(row))
    } else for (const line of series) {
      const newId = crypto.randomUUID()
      if (!removed) added.push({ ...line, ...fields, id: newId, from: origin.date })
      // Later one-off changes belong to the old line, so they move across to the new one.
      for (const o of await oneOffs(cycle.id, line.id, origin.date)) {
        if (removed && o.live && o.row.done) continue
        if (o.live) await tx.remove('blocks', o.row.id)
        if (removed) continue
        const nextId = occurrenceId('c', cycle.id, newId, o.date)
        await tx.put('blocks', nextId, fieldsOf(o.row))
        if (!o.live) await tx.remove('blocks', nextId)
      }
    }
    await tx.patch('cycles', cycle.id, { items: [...endLines(cycle, series, origin.date), ...added] })
  })
}

/** Stops lines just before a date, keeping what they did until then. */
const endLines = (cycle: Cycle, lines: CycleItem[], date: string) => {
  const ending = new Set(lines.map((l) => l.id))
  return cycle.items.map((i) => (ending.has(i.id) ? { ...i, until: addDays(date, -1) } : i))
}

/** Ticking a to-do also finishes its block for the day, so its hours still count. */
export const setActivityDone = (a: Activity, done: boolean, date: string) =>
  change(`${done ? 'Finished' : 'Reopened'} ${a.title}`, null, async (tx) => {
    const block = done ? (await blocksOn(date)).find((b) => b.activityId === a.id && !b.done) : undefined
    if (block) await patchBlock(tx, block, { done })
    await tx.patch('activities', a.id, { doneAt: done ? Date.now() : null })
  })

/** Counts a plain block towards a goal, by giving it a routine of its own there. */
export const linkGoal = (block: Block, goal: Campaign, routine: Omit<Activity, 'id' | 'updatedAt' | 'deletedAt'>) =>
  change(`${block.label} counts towards ${goal.title}`, block.date, async (tx) => {
    const same = (await db.activities.toArray()).find((a) =>
      a.deletedAt === null && a.doneAt === null && a.campaignId === goal.id && a.title.toLowerCase() === block.label.toLowerCase())
    const activityId = same?.id ?? await tx.add('activities', { ...routine, campaignId: goal.id, defaultLength: block.lengthMin })
    await patchBlock(tx, block, { activityId })
  })

const linesFor = (fields: BlockFields, days: number[]): CycleItem[] => {
  const { startMin, lengthMin, label, ink, activityId, remind } = fields
  return days.map((weekday) => ({
    id: crypto.randomUUID(), startMin, lengthMin, label, ink, activityId, remind, week: 0, weekday, from: null, until: null,
  }))
}

/** One repeating block is a cycle with a single line in it, so holidays and one-off changes just work. */
export const addRepeat = (fields: BlockFields, weeks: number, days: number[]) =>
  change(`Added ${fields.label}, repeating`, fields.date, async (tx) => {
    const clash = (await blocksOn(fields.date)).find((b) => overlaps(b, fields))
    if (clash) throw new Error(`${clash.label} is already there on the first day.`)
    await tx.add('cycles', {
      name: fields.label, weeks, startDate: fields.date, endDate: FOREVER, templates: {}, items: linesFor(fields, days),
    })
  })

/**
 * Sets how a block repeats from its own date on, or stops it with null. Earlier days and
 * anything already finished stay as they were. Gives the id the block has afterwards.
 */
export function setRepeat(block: Block, repeat: { weeks: number; days: number[] } | null) {
  const fields = fieldsOf(block)
  const cycleId = crypto.randomUUID()
  const lines = repeat ? linesFor(fields, repeat.days) : []
  const planned = (date: string) => lines.find((l) => l.weekday === weekday(date))
  const own = planned(block.date)
  const id = own ? occurrenceId('c', cycleId, own.id, block.date) : crypto.randomUUID()
  const saved = change(
    repeat ? `${block.label} repeats` : `${block.label} no longer repeats`, block.date,
    async (tx) => {
      const origin = originOf(block.id)
      const cycle = origin ? await db.cycles.get(origin.cycleId) : undefined
      const item = cycle?.items.find((i) => i.id === origin!.itemId)
      const next: Cycle | null = repeat && {
        id: cycleId, name: block.label, weeks: repeat.weeks, startDate: block.date, endDate: FOREVER,
        templates: {}, items: lines, updatedAt: 0, deletedAt: null,
      }
      if (cycle && item) {
        const series = seriesOf(cycle, item)
        for (const line of series)
          for (const o of await oneOffs(cycle.id, line.id, block.date)) {
            const runs = next && cycleWeek(next, o.date) === 0 ? planned(o.date) : undefined
            if (o.live && (o.date === block.date || !o.row.done || runs)) await tx.remove('blocks', o.row.id)
            // What was finished or skipped stays so if the new repeat still falls on that day.
            if (o.date === block.date || !runs || (o.live && !o.row.done)) continue
            const nextId = occurrenceId('c', cycleId, runs.id, o.date)
            await tx.put('blocks', nextId, fieldsOf(o.row))
            if (!o.live) await tx.remove('blocks', nextId)
          }
        await tx.patch('cycles', cycle.id, { items: endLines(cycle, series, block.date) })
      } else await tx.remove('blocks', block.id)
      if (next) {
        const { id: _, updatedAt: __, deletedAt: ___, ...rest } = next
        await tx.add('cycles', rest, cycleId)
      }
      if (!own || block.done) await tx.put('blocks', id, fields)
    },
  )
  return { id, saved }
}

/** Stops a repeat from a date on. What was finished stays. */
export const stopRepeat = (cycle: Cycle, lines: CycleItem[], date: string) =>
  change(`${lines[0].label} no longer repeats`, null, async (tx) => {
    for (const line of lines)
      for (const o of await oneOffs(cycle.id, line.id, date))
        if (o.live && !o.row.done) await tx.remove('blocks', o.row.id)
    await tx.patch('cycles', cycle.id, { items: endLines(cycle, lines, date) })
  })

/** The last day a repeating block runs, or null to carry on. */
export const setRepeatEnd = (block: Block, until: string | null) =>
  change(until ? `${block.label} repeats until ${shortDate(until)}` : `${block.label} repeats with no end`, block.date, async (tx) => {
    const origin = originOf(block.id)
    const cycle = origin ? await db.cycles.get(origin.cycleId) : undefined
    const item = cycle?.items.find((i) => i.id === origin!.itemId)
    if (!cycle || !item) return
    const ids = new Set(seriesOf(cycle, item).map((i) => i.id))
    await tx.patch('cycles', cycle.id, { items: cycle.items.map((i) => (ids.has(i.id) ? { ...i, until } : i)) })
  })
