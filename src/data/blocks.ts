import { gaps, nearestFit, overlaps } from '../../shared/layout'
import { occurrenceId, originOf } from '../../shared/ordo'
import type { Activity, Block, PlanItem } from '../../shared/records'
import { addDays, SNAP } from '../../shared/time'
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

const fieldsOf = ({ date, startMin, lengthMin, label, activityId, ink, done }: Block): BlockFields =>
  ({ date, startMin, lengthMin, label, activityId, ink, done })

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

/** Puts an activity in the earliest gap that fits, from the given minute on. */
export const placeEarliest = (a: Activity, date: string, from: number, to: number) =>
  change(`Added ${a.title}`, date, async (tx) => {
    const open = gaps(await blocksOn(date), { from: Math.ceil(from / SNAP) * SNAP, to })
    const gap = open.find((g) => g.to - g.from >= a.defaultLength)
    if (!gap) throw new Error(`No gap long enough for ${a.title} today.`)
    await tx.add('blocks', blockFrom(a, date, gap.from, a.defaultLength))
  })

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

/** Carries a one-off change of a repeated block forward to every later date. */
export const applyFromNow = (id: string, removed: boolean) => {
  const origin = originOf(id)!
  return change(removed ? 'Deleted from now on' : 'Changed from now on', origin.date, async (tx) => {
    const row = await db.blocks.get(id)
    const cycle = await db.cycles.get(origin.cycleId)
    if (!row || !cycle) return
    const fields = {
      startMin: row.startMin, lengthMin: row.lengthMin, label: row.label,
      ink: row.ink, activityId: row.activityId,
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
    const newId = crypto.randomUUID()
    const items = cycle.items.map((i) =>
      i.id === item.id ? { ...i, until: addDays(origin.date, -1) } : i,
    )
    if (!removed) items.push({ ...item, ...fields, id: newId, from: origin.date })
    // Later one-off changes belong to the old item, so they move across to the new one.
    const prefix = occurrenceId('c', cycle.id, item.id, '')
    const later = await db.blocks
      .filter((b) => !b.void && b.id.startsWith(prefix) && b.id.slice(prefix.length) >= origin.date)
      .toArray()
    for (const b of later) {
      if (b.deletedAt === null) await tx.remove('blocks', b.id)
      if (removed) continue
      const nextId = occurrenceId('c', cycle.id, newId, b.id.slice(prefix.length))
      await tx.put('blocks', nextId, fieldsOf(b))
      if (b.deletedAt !== null) await tx.remove('blocks', nextId)
    }
    await tx.patch('cycles', cycle.id, { items })
  })
}

/** Ticking a to-do also finishes its block for the day, so its hours still count. */
export const setActivityDone = (a: Activity, done: boolean, date: string) =>
  change(`${done ? 'Finished' : 'Reopened'} ${a.title}`, null, async (tx) => {
    const block = done ? (await blocksOn(date)).find((b) => b.activityId === a.id && !b.done) : undefined
    if (block) await patchBlock(tx, block, { done })
    await tx.patch('activities', a.id, { doneAt: done ? Date.now() : null })
  })

/** Repeats run until they are stopped, so their end is simply far away. */
const FOREVER = '2099-12-31'

/** One repeating block is a cycle with a single line in it, so holidays and one-off changes just work. */
export const addRepeat = (fields: BlockFields, weeks: number, days: number[]) =>
  change(`Added ${fields.label}, repeating`, fields.date, async (tx) => {
    const clash = (await blocksOn(fields.date)).find((b) => overlaps(b, fields))
    if (clash) throw new Error(`${clash.label} is already there on the first day.`)
    const { startMin, lengthMin, label, ink, activityId } = fields
    await tx.add('cycles', {
      name: label, weeks, startDate: fields.date, endDate: FOREVER, templates: {},
      items: days.map((weekday) => ({
        id: crypto.randomUUID(), startMin, lengthMin, label, ink, activityId,
        week: 0, weekday, from: null, until: null,
      })),
    })
  })
