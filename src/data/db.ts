import Dexie, { type EntityTable } from 'dexie'
import { guessKind, newActivity } from '../../shared/activities'
import { type DayRule, RULE } from '../../shared/daytypes'
import { cycleWeek, isPattern } from '../../shared/ordo'
import { type Kind, TABLES, type TableName, type Tables, type Tab } from '../../shared/records'
import { addDays, fastiNow, weekday } from '../../shared/time'
import { heldDays } from '../../shared/vows'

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

/** Carries the count of anything asked about several times a day over to one tick a day. */
export async function alignVows() {
  const old = await db.vows.filter((v) => !v.since).toArray()
  if (!old.length) return
  const checkins = await db.checkins.toArray()
  const today = fastiNow(new Date()).date
  for (const v of old) {
    const before = checkins.filter((c) => c.date < today || c.state === 'slipped')
    await db.vows.put({ ...v, startCount: heldDays(v, before), since: today, updatedAt: v.updatedAt + 1, dirty: 1 })
  }
}

/** Day templates set inside a semester pattern become rules of their own, on the same days as before. */
export async function alignPatterns() {
  const old = await db.cycles.filter((c) => c.deletedAt === null && isPattern(c) && Object.keys(c.templates).length > 0).toArray()
  for (const c of old) {
    const days = new Map<string, string[]>()
    for (let i = 0, d = c.startDate; i < 7 * c.weeks; i++, d = addDays(c.startDate, i)) {
      const typeId = c.templates[`${cycleWeek(c, d)}-${weekday(d)}`]
      if (typeId) days.set(typeId, [...(days.get(typeId) ?? []), d])
    }
    for (const [typeId, dates] of days) {
      const id = `${c.id}|${typeId}`
      const value: DayRule = { id, typeId, unit: 'week', every: c.weeks, dates, until: c.endDate, made: 1 }
      if (!(await db.prefs.get(RULE + id))) await db.prefs.put({ id: RULE + id, value, updatedAt: 1, deletedAt: null, dirty: 1 })
    }
    await db.cycles.put({ ...c, templates: {}, updatedAt: c.updatedAt + 1, dirty: 1 })
  }
}

/**
 * Makes a task of every step on an open checklist, inside the task it was on. Their ids come from
 * the step, so every device makes the same ones.
 */
export async function alignSteps() {
  const old = await db.activities.filter((a) => a.deletedAt === null && a.doneAt === null && !!a.checklist?.length).toArray()
  if (!old.length) return
  const tabs = (await db.tabs.toArray()).filter((t) => t.deletedAt === null).sort((a, b) => a.order - b.order)
  for (const a of old) {
    const own = tabs.find((t) => t.id === a.tabId)
    const tab = own?.kind === 'project' ? tabs.find((t) => t.kind === 'task') ?? own : own
    if (!tab) continue
    const ids: string[] = []
    for (const s of a.checklist!) {
      const id = `${a.id}-${s.id}`
      ids.push(id)
      // Ticked at a time long gone, so that it does not count as done this week.
      const doneAt = s.done && tab.kind === 'task' ? 1 : null
      if (!(await db.activities.get(id))) await db.activities.put({ ...newActivity(s.text, tab), id, doneAt, updatedAt: a.updatedAt, deletedAt: null, dirty: 1 })
    }
    await db.activities.put({ ...a, checklist: [], parts: [...new Set([...(a.parts ?? []), ...ids])], updatedAt: a.updatedAt + 1, dirty: 1 })
  }
}

// updatedAt 1 means a renamed list from another device always wins over this default.
db.on('ready', () =>
  db.transaction('rw', [db.tabs, db.activities, db.vows, db.checkins, db.cycles, db.prefs], async () => {
    const last = Math.max(-1, ...(await db.tabs.toArray()).map((t) => t.order))
    for (const t of FIRST_TABS)
      if (!(await db.tabs.get(t.id)))
        await db.tabs.put({ ...t, order: Math.max(t.order, last + 1), updatedAt: 1, deletedAt: null, dirty: 1 })
    await alignKinds()
    await alignVows()
    await alignPatterns()
    await alignSteps()
  }),
)
