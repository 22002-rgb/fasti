import Dexie, { type EntityTable } from 'dexie'

export interface Block {
  id: string
  /** The Fasti day, 5am to 5am, as YYYY-MM-DD. */
  date: string
  startMin: number
  lengthMin: number
  label: string
  /** Filled from step 2, when a block can come from an activity. */
  activityId: string | null
  ink: boolean
  done: boolean
  updatedAt: number
  /** Deleted blocks are kept as markers so that sync can pass the deletion on. */
  deletedAt: number | null
}

export interface Setting {
  key: string
  value: unknown
}

export const db = new Dexie('fasti') as Dexie & {
  blocks: EntityTable<Block, 'id'>
  settings: EntityTable<Setting, 'key'>
}
db.version(1).stores({ blocks: 'id, date', settings: 'key' })
