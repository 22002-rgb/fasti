import Dexie, { type EntityTable } from 'dexie'
import { TABLES, type TableName, type Tables } from '../../shared/records'

/** On the device, each record also carries a mark saying it still has to be sent. */
export type Local<T> = T & { dirty: 0 | 1 }

export interface Setting {
  key: string
  value: unknown
}

type Db = Dexie & { [K in TableName]: EntityTable<Local<Tables[K]>, 'id'> } & {
  /** This device only: sync position and sign-in state. Never synced. */
  settings: EntityTable<Setting, 'key'>
}

export const db = new Dexie('fasti') as Db
db.version(1).stores({ blocks: 'id, date', settings: 'key' })
db.version(2)
  .stores({
    ...Object.fromEntries(TABLES.map((t) => [t, 'id, dirty'])),
    blocks: 'id, date, dirty',
    checkins: 'id, vowId, date, dirty',
  })
  .upgrade(async (tx) => {
    await tx.table('blocks').toCollection().modify({ dirty: 1 })
    const hours = await tx.table('settings').get('hours')
    if (hours) {
      const now = Date.now()
      await tx.table('prefs').put({
        id: 'hours', value: hours.value, updatedAt: now, deletedAt: null, dirty: 1,
      })
    }
  })

/** The only thing Fasti starts with: three tab names, with the same ids on every device. */
export const FIRST_TABS = [
  { id: 'must', name: 'Must do', order: 0, must: true },
  { id: 'should', name: 'Should do', order: 1, must: false },
  { id: 'culture', name: 'Culture', order: 2, must: false },
]
// updatedAt 1 means a renamed tab from another device always wins over this default.
db.on('ready', () =>
  db.transaction('rw', db.tabs, async () => {
    for (const t of FIRST_TABS)
      if (!(await db.tabs.get(t.id)))
        await db.tabs.put({ ...t, updatedAt: 1, deletedAt: null, dirty: 1 })
  }),
)
