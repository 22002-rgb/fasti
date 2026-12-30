import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Activity, Block } from '../shared/records'
import { addDays, mondayOf } from '../shared/time'
import {
  addBlock, blockFrom, type BlockFields, changeBlock, deleteBlock, deleteFromNow, idAfterMove, moveBlock, renameActivity, setDone, stopRepeat,
} from '../src/data/blocks'
import { db } from '../src/data/db'
import { blocksOn, change, undo } from '../src/data/store'

const TUE = '2027-03-02'
const WED = addDays(TUE, 1)
const week = (n: number, d = TUE) => addDays(d, 7 * n)
const at = (date: string, startMin = 1080) =>
  ({ date, startMin, lengthMin: 60, label: 'Gym', activityId: null, done: false })
const labels = async (d: string) => (await blocksOn(d)).map((b) => `${b.label}@${b.startMin}${b.done ? ' done' : ''}`)
const only = async (d: string) => (await blocksOn(d))[0]
const everything = async () => {
  const live = (rows: { deletedAt: number | null }[]) => rows.filter((r) => r.deletedAt === null)
  const plain = (rows: object[]) => rows.map((r) => ({ ...r, updatedAt: 0 }))
  return JSON.stringify([plain(live(await db.blocks.toArray())), plain(live(await db.cycles.toArray()))])
}
async function move(b: Block, date: string, startMin = b.startMin) {
  const id = idAfterMove(b, date)
  const step = await moveBlock(b, { date, startMin, lengthMin: b.lengthMin }, id, TUE)
  return { id, step: step! }
}

/** A block that repeats, as made before day types. */
const addRepeat = ({ date, done: _, ...line }: BlockFields, weeks: number, days: number[]) =>
  change('', null, (tx) => tx.add('cycles', {
    name: line.label, weeks, startDate: mondayOf(date), endDate: '2099-12-31', templates: {},
    items: days.map((weekday) => ({ ...line, id: crypto.randomUUID(), week: 0, weekday, from: date, until: null })),
  }))

beforeEach(() => Promise.all([
  db.blocks.clear(), db.cycles.clear(), db.events.clear(), db.templates.clear(), db.activities.clear(),
]))

describe('moving between days', () => {
  it('moves an ordinary block and back', async () => {
    await addBlock(at(TUE))
    const { id, step } = await move(await only(TUE), WED, 600)
    expect(step.message).toBe('Moved Gym to Tomorrow, 10am')
    expect(await labels(TUE)).toEqual([])
    expect(await labels(WED)).toEqual(['Gym@600'])
    expect((await only(WED)).id).toBe(id)
    await undo(step)
    expect(await labels(TUE)).toEqual(['Gym@1080'])
    expect(await labels(WED)).toEqual([])
  })
  it('refuses a taken time, saved or repeated', async () => {
    await addRepeat(at(WED), 1, [2])
    await addBlock(at(TUE))
    await expect(move(await only(TUE), WED)).rejects.toThrow('already there')
    expect(await labels(TUE)).toEqual(['Gym@1080'])
  })
  it('moves one of a series without it growing back', async () => {
    await addRepeat(at(TUE), 1, [1])
    const { step } = await move(await only(week(1)), week(1, WED))
    expect(await labels(week(1))).toEqual([])
    expect(await labels(week(1, WED))).toEqual(['Gym@1080'])
    expect(await labels(week(2))).toEqual(['Gym@1080'])
    await undo(step)
    expect(await labels(week(1))).toEqual(['Gym@1080'])
    expect(await labels(week(1, WED))).toEqual([])
  })
})

describe('a series', () => {
  it('deletes one, or all from there on', async () => {
    await addRepeat(at(TUE), 1, [1, 2])
    await setDone(await only(week(3)), true)
    await deleteBlock(await only(week(1)))
    expect(await labels(week(1))).toEqual([])
    expect(await labels(week(2))).toEqual(['Gym@1080'])
    const before = await everything()
    const step = await deleteFromNow(await only(week(2)))
    expect(await labels(week(1, WED))).toEqual(['Gym@1080'])
    expect(await labels(week(2))).toEqual([])
    expect(await labels(week(2, WED))).toEqual([])
    expect(await labels(week(3))).toEqual(['Gym@1080 done'])
    await undo(step!)
    expect(await everything()).toBe(before)
  })
  it('stops from a day on, leaving what was before', async () => {
    await addRepeat(at(TUE), 2, [1])
    const [cycle] = await db.cycles.toArray()
    const step = await stopRepeat(cycle, cycle.items, week(1))
    expect(await labels(TUE)).toEqual(['Gym@1080'])
    expect(await labels(week(2))).toEqual([])
    await undo(step!)
    expect(await labels(week(2))).toEqual(['Gym@1080'])
  })
})

it('renames what is planned for a task, not what is finished or named by hand', async () => {
  const a = { id: 'a', title: 'Gym' } as Activity
  await db.activities.put({ ...a, updatedAt: 1, deletedAt: null, dirty: 0 } as never)
  await addBlock({ ...blockFrom(a, TUE, 600), done: true })
  await addBlock(blockFrom(a, TUE, 700 - 10))
  await addBlock({ ...blockFrom(a, TUE, 900), label: 'Legs' })
  await addRepeat({ ...blockFrom(a, WED, 600) }, 1, [2])
  const step = await renameActivity(a, 'Weights')
  expect(await labels(TUE)).toEqual(['Gym@600 done', 'Weights@690', 'Legs@900'])
  expect(await labels(week(1, WED))).toEqual(['Weights@600'])
  await undo(step!)
  expect(await labels(week(1, WED))).toEqual(['Gym@600'])
})

it('never overlaps or loses a day across random moves and repeats, and undoes to empty', async () => {
  let seed = 7
  const pick = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  const steps = []
  for (let i = 0; i < 120; i++) {
    const day = addDays(TUE, pick(21))
    const blocks = await blocksOn(day)
    const b = blocks[pick(blocks.length || 1)]
    try {
      if (!b || i % 4 === 0) steps.push(await addRepeat({ ...at(day, 480 + 60 * pick(14)), label: `G${i}` }, 1 + pick(2), [(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]))
      else if (i % 4 === 1) {
        const { step } = await move(b, addDays(b.date, pick(7) - 3), 480 + 60 * pick(14))
        steps.push(step)
      } else if (i % 4 === 2) steps.push(await changeBlock(b, { startMin: 480 + 60 * pick(14) }, 'Moved'))
      else steps.push(await setDone(b, !b.done))
    } catch (e) {
      expect((e as Error).message).toMatch(/already there|does not run/)
    }
    for (let d = 0; d < 28; d++) {
      const all = await blocksOn(addDays(TUE, d))
      for (const [n, x] of all.entries()) if (n) expect(all[n - 1].startMin + all[n - 1].lengthMin).toBeLessThanOrEqual(x.startMin)
    }
  }
  for (const s of steps.reverse()) if (s) await undo(s)
  for (let d = 0; d < 35; d++) expect(await labels(addDays(TUE, d))).toEqual([])
})
