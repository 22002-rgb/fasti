import { type Moved, nearestFit, overlaps, type Slot } from '../../shared/layout'
import { cycleWeek, FOREVER, occurrenceId, originOf, seriesOf } from '../../shared/ordo'
import type { Activity, Block, Cycle, CycleItem, PlanItem } from '../../shared/records'
import { addDays, dayLabel, formatTime, mondayOf, shortDate, SNAP, weekday } from '../../shared/time'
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

/** Changes a block, together with any neighbours that give way to it. */
export const changeBlock = (block: Block, fields: Partial<BlockFields>, verb: string, moved: Moved[] = []) =>
  change(`${verb} ${fields.label ?? block.label}`, block.date, async (tx) => {
    const giving = new Map(moved.map((m) => [m.id, m]))
    const others = (await blocksOn(block.date)).filter((b) => b.id !== block.id)
    const next = [{ ...block, ...fields }, ...others.map((o) => ({ ...o, ...giving.get(o.id) }))]
    if (next.some((a, i) => next.slice(i + 1).some((b) => overlaps(a, b)))) throw new Error('Another block is already there.')
    await patchBlock(tx, block, fields)
    for (const o of others) {
      const to = giving.get(o.id)
      if (to) await patchBlock(tx, o, { startMin: to.startMin, lengthMin: to.lengthMin })
    }
  })

export const deleteBlock = (block: Block) =>
  change(`Deleted ${block.label}`, block.date, async (tx) => {
    if (!(await isSaved(block.id))) await tx.put('blocks', block.id, fieldsOf(block))
    await tx.remove('blocks', block.id)
  })

/** Finishing a to-do's block finishes the to-do. For a routine or a project it is one session done. */
export const setDone = (block: Block, done: boolean) =>
  change(`${done ? 'Finished' : 'Reopened'} ${block.label}`, block.date, async (tx) => {
    await patchBlock(tx, block, { done })
    const activity = block.activityId ? await db.activities.get(block.activityId) : undefined
    if (activity?.kind === 'task')
      await tx.patch('activities', activity.id, { doneAt: done ? Date.now() : null })
  })

/** Everything lands at the shortest length, to be stretched while planning. */
export const blockFrom = (a: Activity, date: string, startMin: number, lengthMin = SNAP): BlockFields =>
  ({ date, startMin, lengthMin, label: a.title, activityId: a.id, ink: false, done: false })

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

/** The template a repeated block comes from, if it comes from one. */
const templateOf = async (itemId: string) =>
  (await db.templates.toArray()).find((t) => t.items.some((i) => i.id === itemId))

/** Makes the way one repeated block was changed the way it is from then on. */
export const makeUsual = (block: Block) => {
  const origin = originOf(block.id)!
  return change(`${block.label} is now usually ${formatTime(block.startMin)}`, block.date, async (tx) => {
    const cycle = await db.cycles.get(origin.cycleId)
    if (!cycle) return
    const { startMin, lengthMin, label, ink, activityId, remind } = block
    const fields = { startMin, lengthMin, label, ink, activityId, remind }
    if (origin.kind === 'template') {
      const template = await templateOf(origin.itemId)
      if (template)
        await tx.patch('templates', template.id, {
          items: template.items.map((i) => (i.id === origin.itemId ? { ...i, ...fields } : i)),
        })
      return
    }
    const item = cycle.items.find((i) => i.id === origin.itemId)
    if (!item) return
    const series = seriesOf(cycle, item)
    const added: CycleItem[] = []
    for (const line of series) {
      const newId = crypto.randomUUID()
      added.push({ ...line, ...fields, id: newId, from: origin.date })
      // Later one-off changes belong to the old line, so they move across to the new one.
      for (const o of await oneOffs(cycle.id, line.id, origin.date)) {
        if (o.live) await tx.remove('blocks', o.row.id)
        const nextId = occurrenceId('c', cycle.id, newId, o.date)
        await tx.put('blocks', nextId, fieldsOf(o.row))
        if (!o.live) await tx.remove('blocks', nextId)
      }
    }
    await tx.patch('cycles', cycle.id, { items: [...endLines(cycle, series, origin.date), ...added] })
  })
}

/** Deletes a repeated block and every later one. Those already finished stay. */
export const deleteFromNow = (block: Block) =>
  change(`Deleted ${block.label} from now on`, block.date, async (tx) => {
    const origin = originOf(block.id)
    const cycle = origin && (await db.cycles.get(origin.cycleId))
    if (!origin || !cycle) return
    if (origin.kind === 'template') {
      const template = await templateOf(origin.itemId)
      if (template) await tx.patch('templates', template.id, { items: template.items.filter((i) => i.id !== origin.itemId) })
    } else {
      const item = cycle.items.find((i) => i.id === origin.itemId)
      if (item) await endSeries(tx, cycle, seriesOf(cycle, item), block.date)
    }
    if (await isSaved(block.id)) await tx.remove('blocks', block.id)
  })

/** Whether a repeated block differs on its day from how it is usually planned. */
export function strays(block: Block, items: PlanItem[]): boolean {
  const usual = items.find((i) => i.id === originOf(block.id)?.itemId)
  return !!usual && (
    usual.startMin !== block.startMin || usual.lengthMin !== block.lengthMin || usual.label !== block.label ||
    usual.ink !== block.ink || (usual.remind ?? null) !== (block.remind ?? null))
}

/** Stops lines just before a date, keeping what they did until then. */
const endLines = (cycle: Cycle, lines: CycleItem[], date: string) => {
  const ending = new Set(lines.map((l) => l.id))
  return cycle.items.map((i) => (ending.has(i.id) ? { ...i, until: addDays(date, -1) } : i))
}

/** Ends lines from a date on, taking their unfinished one-off changes with them. */
async function endSeries(tx: Tx, cycle: Cycle, lines: CycleItem[], date: string) {
  for (const line of lines)
    for (const o of await oneOffs(cycle.id, line.id, date))
      if (o.live && !o.row.done) await tx.remove('blocks', o.row.id)
  await tx.patch('cycles', cycle.id, { items: endLines(cycle, lines, date) })
}

/**
 * Ends lines from a date on in favour of a new repeat, if any. What was finished or skipped
 * stays so where the new one still falls on that day. `own` is a day the caller looks after.
 */
async function handOver(tx: Tx, cycle: Cycle, lines: CycleItem[], date: string, next: Cycle | null, own?: string) {
  for (const line of lines)
    for (const o of await oneOffs(cycle.id, line.id, date)) {
      const runs = next && cycleWeek(next, o.date) === 0 ? next.items.find((l) => l.weekday === weekday(o.date)) : undefined
      if (o.live && (o.date === own || !o.row.done || runs)) await tx.remove('blocks', o.row.id)
      if (o.date === own || !runs || (o.live && !o.row.done)) continue
      const nextId = occurrenceId('c', next!.id, runs.id, o.date)
      await tx.put('blocks', nextId, fieldsOf(o.row))
      if (!o.live) await tx.remove('blocks', nextId)
    }
  await tx.patch('cycles', cycle.id, { items: endLines(cycle, lines, date) })
}

const saveCycle = async (tx: Tx, { id, updatedAt: _, deletedAt: __, ...fields }: Cycle) => tx.add('cycles', fields, id)

/** Ticking a to-do also finishes its block for the day, so its hours still count. */
export const setActivityDone = (a: Activity, done: boolean, date: string) =>
  change(`${done ? 'Finished' : 'Reopened'} ${a.title}`, null, async (tx) => {
    const block = done ? (await blocksOn(date)).find((b) => b.activityId === a.id && !b.done) : undefined
    if (block) await patchBlock(tx, block, { done })
    await tx.patch('activities', a.id, { doneAt: done ? Date.now() : null })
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
  const own = lines.find((l) => l.weekday === weekday(block.date))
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
      if (cycle && item) await handOver(tx, cycle, seriesOf(cycle, item), block.date, next, block.date)
      else await tx.remove('blocks', block.id)
      if (next) await saveCycle(tx, next)
      if (!own || block.done) await tx.put('blocks', id, fields)
    },
  )
  return { id, saved }
}

/** Two quick changes to one repeat: the second must not start from what the first replaced. */
async function mustBeCurrent(cycle: Cycle) {
  if ((await db.cycles.get(cycle.id))?.updatedAt !== cycle.updatedAt) throw new Error('That was still changing. Please try again.')
}

/** Stops a repeat from a date on. What was finished stays. */
export const stopRepeat = (cycle: Cycle, lines: CycleItem[], date: string) =>
  change(`${lines[0].label} no longer repeats`, null, async (tx) => {
    await mustBeCurrent(cycle)
    await endSeries(tx, cycle, lines, date)
  })

export interface SeriesFields extends Slot {
  weeks: number
  days: number[]
  until: string | null
}
/**
 * Changes a repeat from today on. Days already behind stay as they were, and one that comes
 * every few weeks keeps to the same weeks.
 */
export const editSeries = (cycle: Cycle, lines: CycleItem[], fields: SeriesFields, today: string) =>
  change(`Changed ${lines[0].label}`, null, async (tx) => {
    await mustBeCurrent(cycle)
    let next = cycle.startDate > today ? cycle.startDate : today
    const runs = (d: string) => cycleWeek(cycle, d) === lines[0].week && lines.some((l) => l.weekday === weekday(d))
    for (let i = 0; i < 7 * cycle.weeks && !runs(next); i++) next = addDays(next, 1)
    const from = mondayOf(next) > today ? mondayOf(next) : today
    const { startMin, lengthMin, weeks, days, until } = fields
    const { label, ink, activityId, remind } = lines[0]
    const plan = linesFor({ date: from, startMin, lengthMin, label, ink, activityId, remind, done: false }, days)
    const made: Cycle = {
      id: crypto.randomUUID(), name: label, weeks, startDate: from, endDate: FOREVER, templates: {},
      items: plan.map((l) => ({ ...l, until })), updatedAt: 0, deletedAt: null,
    }
    await handOver(tx, cycle, lines, from, made)
    await saveCycle(tx, made)
  })

/** Renames a task, along with everything still planned for it. */
export const renameActivity = (a: Activity, title: string) =>
  change(`Renamed ${title}`, null, async (tx) => {
    await tx.patch('activities', a.id, { title })
    const mine = (x: { activityId: string | null; label: string }) => x.activityId === a.id && x.label === a.title
    for (const b of await db.blocks.filter((x) => x.deletedAt === null && !x.done && mine(x)).toArray())
      await tx.patch('blocks', b.id, { label: title })
    for (const c of await db.cycles.filter((x) => x.deletedAt === null && x.items.some(mine)).toArray())
      await tx.patch('cycles', c.id, { items: c.items.map((i) => (mine(i) ? { ...i, label: title } : i)) })
    for (const t of await db.templates.filter((x) => x.deletedAt === null && x.items.some(mine)).toArray())
      await tx.patch('templates', t.id, { items: t.items.map((i) => (mine(i) ? { ...i, label: title } : i)) })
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
