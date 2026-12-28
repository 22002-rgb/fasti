import { isValidSlot, overlaps } from '../domain/layout'
import { type Block, db } from './db'

export type BlockFields = Omit<Block, 'id' | 'updatedAt' | 'deletedAt'>
type Change = Partial<Omit<Block, 'id' | 'updatedAt'>>

/** What it takes to reverse one change. */
export interface UndoStep {
  id: string
  date: string
  message: string
  restore: Change
}

export class NoRoomError extends Error {
  constructor() {
    super('Another block is already there.')
  }
}

export async function blocksOn(date: string): Promise<Block[]> {
  const all = await db.blocks.where('date').equals(date).toArray()
  return all.filter((b) => b.deletedAt === null).sort((a, b) => a.startMin - b.startMin)
}

/** Every save passes through here, inside a transaction, so blocks can never overlap. */
async function save(block: Block) {
  if (block.deletedAt === null) {
    if (!isValidSlot(block)) throw new Error('That time is outside the day.')
    const others = await blocksOn(block.date)
    if (others.some((o) => o.id !== block.id && overlaps(o, block))) throw new NoRoomError()
  }
  await db.blocks.put({ ...block, updatedAt: Date.now() })
}

export function addBlock(fields: BlockFields): Promise<UndoStep> {
  return db.transaction('rw', db.blocks, async () => {
    const id = crypto.randomUUID()
    await save({ ...fields, id, updatedAt: 0, deletedAt: null })
    return {
      id,
      date: fields.date,
      message: `Added ${fields.label}`,
      restore: { deletedAt: Date.now() },
    }
  })
}

/** Applies a change. Returns null when there was nothing to change. */
export function changeBlock(id: string, change: Change, verb: string): Promise<UndoStep | null> {
  return db.transaction('rw', db.blocks, async () => {
    const block = await db.blocks.get(id)
    if (!block || block.deletedAt !== null) return null
    const keys = (Object.keys(change) as (keyof Change)[]).filter((k) => change[k] !== block[k])
    if (!keys.length) return null
    await save({ ...block, ...change })
    return {
      id,
      date: block.date,
      message: `${verb} ${change.label ?? block.label}`,
      restore: Object.fromEntries(keys.map((k) => [k, block[k]])) as Change,
    }
  })
}

export const deleteBlock = (id: string) => changeBlock(id, { deletedAt: Date.now() }, 'Deleted')

export function undo(step: UndoStep): Promise<void> {
  return db.transaction('rw', db.blocks, async () => {
    const block = await db.blocks.get(step.id)
    if (block) await save({ ...block, ...step.restore })
  })
}
