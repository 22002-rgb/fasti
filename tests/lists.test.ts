import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import type { Activity, Tab } from '../shared/records'
import { alignKinds, db } from '../src/data/db'
import { getDailyTime, getUsualReminder, setDailyTime, setUsualReminder } from '../src/data/prefs'

const tab = (id: string, name: string, more: Partial<Tab> = {}) => db.tabs.put({ id, name, order: 0, updatedAt: 5, deletedAt: null, dirty: 0, ...more })
const task = (id: string, tabId: string, kind: Activity['kind'] = 'task') =>
  db.activities.put({ id, title: id, tabId, kind, updatedAt: 5, deletedAt: null, dirty: 0 } as never)
beforeEach(() => Promise.all([db.tabs.clear(), db.activities.clear(), db.prefs.clear()]))

it('gives older lists a type, by name or by what is on them, and only once', async () => {
  await tab('a', 'To-do')
  await tab('b', 'Activities')
  await tab('c', 'Culture')
  await tab('d', 'Errands')
  await tab('e', 'Work', { kind: 'project' })
  await Promise.all([task('gym', 'a', 'routine'), task('walk', 'b'), task('read', 'c', 'routine'), task('milk', 'd'), task('ads', 'e')])
  await alignKinds()
  const kinds = async () => Object.fromEntries((await db.tabs.toArray()).map((t) => [t.name, `${t.kind} ${t.updatedAt}`]))
  expect(await kinds()).toEqual({ 'To-do': 'task 6', Activities: 'routine 6', Culture: 'routine 6', Errands: 'task 6', Work: 'project 5' })
  const tasks = async () => Object.fromEntries((await db.activities.toArray()).map((a) => [a.id, `${a.kind} ${a.updatedAt}`]))
  const after = { gym: 'task 6', walk: 'routine 6', read: 'routine 5', milk: 'task 5', ads: 'project 6' }
  expect(await tasks()).toEqual(after)
  await alignKinds()
  expect(await tasks()).toEqual(after)
})

it('remembers the usual reminder', async () => {
  expect(await getUsualReminder()).toBe(null)
  await setUsualReminder(10)
  expect(await getUsualReminder()).toBe(10)
  expect(await getDailyTime()).toBe(1260)
  await setDailyTime(null)
  expect(await getDailyTime()).toBe(null)
})
