import { isValidSlot, nearestFit, overlaps, gaps } from '../../shared/layout'
import { dayTypesOf } from '../../shared/daytypes'
import { byId } from '../../shared/groups'
import { type Plan, resolveDay } from '../../shared/ordo'
import { type Block, TABLES, type TableName, type Tables } from '../../shared/records'
import { SNAP } from '../../shared/time'
import { db, type Local } from './db'

/** What it takes to reverse one change, which may have touched several records. */
export interface UndoStep {
  message: string
  /** The day to show again after undoing, if the change belonged to one. */
  date: string | null
  restore: { table: TableName; id: string; fields: Record<string, unknown> }[]
}

export class NoRoomError extends Error {
  constructor() {
    super('Another block is already there.')
  }
}

type Fields<K extends TableName> = Omit<Tables[K], 'id' | 'updatedAt' | 'deletedAt'>

export interface Tx {
  add<K extends TableName>(table: K, fields: Fields<K>, id?: string): Promise<string>
  /** Creates or replaces the whole record under a known id. */
  put<K extends TableName>(table: K, id: string, fields: Fields<K>): Promise<void>
  patch<K extends TableName>(table: K, id: string, fields: Partial<Tables[K]>): Promise<void>
  remove(table: TableName, id: string): Promise<void>
}

const allTables = () => TABLES.map((t) => db[t])

export async function loadPlan(): Promise<Plan> {
  const [cycles, templates, prefs, activities] = await Promise.all([
    db.cycles.toArray(), db.templates.toArray(), db.prefs.toArray(), db.activities.toArray(),
  ])
  return { cycles, templates, types: dayTypesOf(prefs), tasks: byId(activities) }
}

export async function dayOn(date: string) {
  const saved = await db.blocks.where('date').equals(date).toArray()
  return resolveDay(date, saved, await loadPlan())
}
export const blocksOn = async (date: string) => (await dayOn(date)).blocks

export async function blocksBetween(from: string, to: string): Promise<Block[]> {
  return db.blocks.where('date').between(from, to, true, true).filter((b) => b.deletedAt === null).toArray()
}

/** Later than the record's last change, even if this device's clock runs behind. */
const stamp = (old?: { updatedAt: number }) => Math.max(Date.now(), (old?.updatedAt ?? 0) + 1)

async function write(table: TableName, id: string, next: Record<string, unknown>) {
  const old = await db[table].get(id)
  await db.table(table).put({ ...next, id, updatedAt: stamp(old), dirty: 1 })
  return old
}

/** Saved blocks on a day must be valid and clear of each other. */
async function checkDay(date: string) {
  const saved = (await db.blocks.where('date').equals(date).toArray()).filter((b) => b.deletedAt === null)
  for (const [i, a] of saved.entries()) {
    if (!isValidSlot(a)) throw new Error('That time is outside the day.')
    if (saved.slice(i + 1).some((b) => overlaps(a, b))) throw new NoRoomError()
  }
}

/**
 * Every change goes through here. It saves all of it or none of it, refuses overlapping
 * blocks, and returns how to undo it, or null when nothing changed.
 */
export function change(
  message: string,
  date: string | null,
  work: (tx: Tx) => Promise<unknown>,
): Promise<UndoStep | null> {
  return db.transaction('rw', allTables(), async () => {
    const restore: UndoStep['restore'] = []
    const days = new Set<string>()
    const touch = (table: TableName, r: unknown) => {
      if (table === 'blocks' && r) days.add((r as Block).date)
    }
    const save = async (table: TableName, id: string, next: Record<string, unknown>) => {
      const old = (await write(table, id, next)) as Record<string, unknown> | undefined
      restore.push({ table, id, fields: old ?? { deletedAt: Date.now(), void: true } })
      touch(table, old)
      touch(table, next)
    }
    const tx: Tx = {
      async add(table, fields, id = crypto.randomUUID()) {
        await save(table, id, { ...fields, deletedAt: null })
        return id
      },
      put: (table, id, fields) => save(table, id, { ...fields, deletedAt: null }),
      async patch(table, id, fields) {
        const old = (await db[table].get(id)) as unknown as Record<string, unknown> | undefined
        if (!old || (old.deletedAt !== null && fields.deletedAt !== null)) return
        const changed = Object.entries(fields).some(
          ([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k]),
        )
        if (changed) await save(table, id, { ...old, ...fields })
      },
      remove: (table, id) => tx.patch(table, id, { deletedAt: Date.now() }),
    }
    await work(tx)
    for (const d of days) await checkDay(d)
    return restore.length ? { message, date, restore: restore.reverse() } : null
  })
}

export function undo(step: UndoStep): Promise<void> {
  return db.transaction('rw', allTables(), async () => {
    const days = new Set<string>()
    for (const r of step.restore) {
      // A record that was there before goes back whole, without anything it has gained since.
      const next: Record<string, unknown> = 'id' in r.fields ? r.fields : { ...(await db[r.table].get(r.id)), ...r.fields }
      await write(r.table, r.id, next)
      if (r.table === 'blocks') days.add(next.date as string)
    }
    for (const d of days) await checkDay(d)
  })
}

/**
 * Two devices can each fill the same time while apart. Once they sync, the block changed
 * last gives way: it moves to the nearest gap, or shrinks if none is long enough. Every
 * device applies the same rule, so all of them reach the same day.
 */
export async function settleDay(date: string) {
  const saved = (await db.blocks.where('date').equals(date).toArray()).filter((b) => b.deletedAt === null)
  const placed: Local<Block>[] = []
  for (const b of saved.sort((x, y) => x.updatedAt - y.updatedAt || (x.id < y.id ? -1 : 1))) {
    if (!placed.some((p) => overlaps(p, b))) {
      placed.push(b)
      continue
    }
    let lengthMin = b.lengthMin
    let start = nearestFit(placed, b.startMin, lengthMin)
    if (start === null) {
      lengthMin = Math.max(0, ...gaps(placed).map((g) => g.to - g.from))
      start = lengthMin >= SNAP ? nearestFit(placed, b.startMin, lengthMin) : null
    }
    const moved: Local<Block> = {
      ...b,
      ...(start === null ? { deletedAt: b.updatedAt } : { startMin: start, lengthMin }),
      updatedAt: b.updatedAt + 1,
      dirty: 1,
    }
    await db.blocks.put(moved)
    if (start !== null) placed.push(moved)
  }
}
