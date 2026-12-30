import { endOf, type Moved, overlaps, type Slot, snap } from '../../shared/layout'
import { occurrenceId, originOf, seriesOf } from '../../shared/ordo'
import type { Activity, Block, Cycle, CycleItem } from '../../shared/records'
import { addDays, dayLabel, formatTime, SNAP } from '../../shared/time'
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

const fieldsOf = ({ date, startMin, lengthMin, label, activityId, remind, done }: Block): BlockFields =>
  ({ date, startMin, lengthMin, label, activityId, remind, done })

const isSaved = async (id: string) => (await db.blocks.get(id))?.deletedAt === null

/** Changes one block. A repeated block becomes a one-off for its date as it is changed. */
export async function patchBlock(tx: Tx, block: Block, fields: Partial<BlockFields>) {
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
  change(`${done ? 'Finished' : 'Reopened'} ${block.label}`, block.date, (tx) => settle(tx, block, { done }))
async function settle(tx: Tx, block: Block, fields: Partial<BlockFields> & { done: boolean }) {
  await patchBlock(tx, block, fields)
  const activity = block.activityId ? await db.activities.get(block.activityId) : undefined
  if (activity?.kind === 'task')
    await tx.patch('activities', activity.id, { doneAt: fields.done ? Date.now() : null })
}

/** When a block being worked on would end if it were finished now, or null if that saves nothing. */
export const earlyEnd = (block: Block, minute: number): number | null => {
  const end = Math.max(block.startMin + SNAP, snap(minute))
  return !block.done && block.startMin <= minute && end < endOf(block) ? end : null
}
/** Ends a block now, and starts the next one straight after it, for as long as it was. */
export const finishEarly = (block: Block, next: Block | undefined, end: number) =>
  change(`Finished ${block.label}${next ? `, on to ${next.label}` : ''}`, block.date, async (tx) => {
    await settle(tx, block, { done: true, lengthMin: end - block.startMin })
    if (next) await patchBlock(tx, next, { startMin: end })
  })

/** Everything lands at the shortest length, to be stretched while planning. */
export const blockFrom = (a: Activity, date: string, startMin: number, lengthMin = SNAP): BlockFields =>
  ({ date, startMin, lengthMin, label: a.title, activityId: a.id, done: false })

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

/** Deletes an older repeating block and every later one. Those already finished stay. */
export const deleteFromNow = (block: Block) =>
  change(`Deleted ${block.label} from now on`, block.date, async (tx) => {
    const origin = originOf(block.id)
    const cycle = origin && (await db.cycles.get(origin.cycleId))
    const item = cycle?.items.find((i) => i.id === origin!.itemId)
    if (!cycle || !item) return
    await endSeries(tx, cycle, seriesOf(cycle, item), block.date)
    if (await isSaved(block.id)) await tx.remove('blocks', block.id)
  })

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

/** Ticking a to-do also finishes its block for the day, so its hours still count. */
export const setActivityDone = (a: Activity, done: boolean, date: string) =>
  change(`${done ? 'Finished' : 'Reopened'} ${a.title}`, null, async (tx) => {
    const block = done ? (await blocksOn(date)).find((b) => b.activityId === a.id && !b.done) : undefined
    if (block) await patchBlock(tx, block, { done })
    await tx.patch('activities', a.id, { doneAt: done ? Date.now() : null })
  })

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
