import Dexie, { type EntityTable } from 'dexie'
import { guessKind } from '../../shared/activities'
import { type Kind, TABLES, type TableName, type Tables, type Tab } from '../../shared/records'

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

/** The only thing Fasti starts with: a list for each type of task, with the same ids on every device. */
export const FIRST_TABS = [
  { id: 'must', name: 'To-do', order: 0, kind: 'task' },
  { id: 'should', name: 'Routines', order: 1, kind: 'routine' },
  { id: 'projects', name: 'Projects', order: 2, kind: 'project' },
] satisfies Pick<Tab, 'id' | 'name' | 'order' | 'kind'>[]

/**
 * Gives a type to any list from before they had one, and makes every task match its list.
 * Each version number goes up by one, so all devices reach the same records without a tug of war.
 */
export async function alignKinds() {
  const [tabs, activities] = await Promise.all([db.tabs.toArray(), db.activities.toArray()])
  const kinds = new Map<string, Kind>()
  for (const t of tabs) {
    const kind = t.kind ?? guessKind(t, activities)
    kinds.set(t.id, kind)
    if (!t.kind) await db.tabs.put({ ...t, kind, updatedAt: t.updatedAt + 1, dirty: 1 })
  }
  for (const a of activities) {
    const kind = kinds.get(a.tabId)
    if (a.deletedAt === null && kind && a.kind !== kind)
      await db.activities.put({ ...a, kind, updatedAt: a.updatedAt + 1, dirty: 1 })
  }
}

// updatedAt 1 means a renamed list from another device always wins over this default.
db.on('ready', () =>
  db.transaction('rw', db.tabs, db.activities, async () => {
    const last = Math.max(-1, ...(await db.tabs.toArray()).map((t) => t.order))
    for (const t of FIRST_TABS)
      if (!(await db.tabs.get(t.id)))
        await db.tabs.put({ ...t, order: Math.max(t.order, last + 1), updatedAt: 1, deletedAt: null, dirty: 1 })
    await alignKinds()
  }),
)
