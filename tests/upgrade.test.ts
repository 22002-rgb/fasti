import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { expect, it } from 'vitest'

it('keeps blocks and hours saved by the first version', async () => {
  const old = new Dexie('fasti')
  old.version(1).stores({ blocks: 'id, date', settings: 'key' })
  await old.table('blocks').put({
    id: 'a', date: '2026-12-29', startMin: 600, lengthMin: 60, label: 'Learning', activityId: null,
    ink: false, done: true, updatedAt: 5, deletedAt: null,
  })
  await old.table('settings').put({ key: 'hours', value: { from: 420, to: 1320 } })
  old.close()

  const { db } = await import('../src/data/db')
  const { blocksOn } = await import('../src/data/store')
  const { getHours } = await import('../src/data/prefs')
  expect((await blocksOn('2026-12-29')).map((b) => [b.label, b.done])).toEqual([['Learning', true]])
  expect(await getHours()).toEqual({ from: 420, to: 1320 })
  expect(await db.blocks.where('dirty').equals(1).count()).toBe(1)
  expect((await db.tabs.toArray()).map((t) => t.name).sort()).toEqual(['Culture', 'Must do', 'Should do'])
})
