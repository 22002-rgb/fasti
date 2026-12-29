import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { repeatsOf } from '../shared/ordo'
import type { Activity, Block } from '../shared/records'
import { addDays } from '../shared/time'
import {
  addBlock, addRepeat, applyFromNow, changeBlock, deleteBlock, idAfterMove, moveBlock, placeEarliest, setDone, setRepeat, setRepeatEnd,
} from '../src/data/blocks'
import { db } from '../src/data/db'
import { blocksOn, change, undo } from '../src/data/store'

const TUE = '2027-03-02'
const WED = addDays(TUE, 1)
const week = (n: number, d = TUE) => addDays(d, 7 * n)
const at = (date: string, startMin = 1080) =>
  ({ date, startMin, lengthMin: 60, label: 'Gym', activityId: null, ink: true, done: false })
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
  it('moves the rest of the series too, once asked', async () => {
    await addRepeat(at(TUE), 1, [1])
    await deleteBlock(await only(week(3)))
    await changeBlock(await only(week(4)), { startMin: 720 }, 'Moved')
    const b = await only(week(1))
    const { id } = await move(b, week(1, WED), 600)
    const before = await everything()
    const step = await applyFromNow(b.id, false, id)
    expect(await labels(TUE)).toEqual(['Gym@1080'])
    for (const n of [1, 2, 4, 9]) {
      expect(await labels(week(n))).toEqual([])
      expect(await labels(week(n, WED))).toEqual(['Gym@600'])
    }
    expect(await labels(week(3, WED))).toEqual([])
    await undo(step!)
    expect(await everything()).toBe(before)
  })
})

describe('a series of several days', () => {
  it('changes together from now on', async () => {
    await addRepeat(at(TUE), 1, [0, 1, 2, 3, 4])
    const b = await only(week(1))
    await changeBlock(b, { startMin: 1140 }, 'Moved')
    await applyFromNow(b.id, false)
    expect(await labels(WED)).toEqual(['Gym@1080'])
    for (const d of [week(1), week(1, WED), week(5, WED)]) expect(await labels(d)).toEqual(['Gym@1140'])
    const c = await only(week(2, WED))
    await deleteBlock(c)
    await applyFromNow(c.id, true)
    expect(await labels(week(2))).toEqual(['Gym@1140'])
    expect(await labels(week(3))).toEqual([])
  })
})

describe('Repeat on a block', () => {
  it('starts from an ordinary block, keeping it finished', async () => {
    await addBlock({ ...at(TUE), done: true })
    const before = await everything()
    const { id, saved } = setRepeat(await only(TUE), { weeks: 2, days: [1] })
    const step = await saved
    expect((await only(TUE)).id).toBe(id)
    expect(await labels(TUE)).toEqual(['Gym@1080 done'])
    expect(await labels(week(1))).toEqual([])
    expect(await labels(week(2))).toEqual(['Gym@1080'])
    expect(repeatsOf(await only(week(2)), await db.cycles.toArray())).toEqual({ weeks: 2, days: [1], until: null, pattern: null })
    await undo(step!)
    expect(await everything()).toBe(before)
  })
  it('changes how often from here on, keeping finished and skipped days', async () => {
    await addRepeat(at(TUE), 1, [1])
    for (const n of [2, 3]) await setDone(await only(week(n)), true)
    await deleteBlock(await only(week(5)))
    const { saved } = setRepeat(await only(week(1)), { weeks: 2, days: [1] })
    const step = await saved
    expect(await labels(TUE)).toEqual(['Gym@1080'])
    expect(await labels(week(1))).toEqual(['Gym@1080'])
    expect(await labels(week(2))).toEqual(['Gym@1080 done'])
    expect(await labels(week(3))).toEqual(['Gym@1080 done'])
    expect(await labels(week(4))).toEqual([])
    expect(await labels(week(5))).toEqual([])
    expect(await labels(week(7))).toEqual(['Gym@1080'])
    await undo(step!)
    expect(await labels(week(4))).toEqual(['Gym@1080'])
  })
  it('stops, leaving this one in place', async () => {
    await addRepeat(at(TUE), 1, [0, 1, 2, 3, 4])
    const { id, saved } = setRepeat(await only(week(1)), null)
    await saved
    expect((await only(week(1))).id).toBe(id)
    expect(await labels(WED)).toEqual(['Gym@1080'])
    expect(await labels(week(1, WED))).toEqual([])
    expect(await labels(week(2))).toEqual([])
  })
  it('takes one line out of a semester pattern and leaves the others', async () => {
    const line = (id: string, weekday: number) =>
      ({ id, week: 0, weekday, startMin: 600, lengthMin: 60, label: 'Lecture', ink: true, activityId: null, from: null, until: null })
    await change('', null, (tx) => tx.add('cycles', {
      name: 'Semester', weeks: 1, startDate: '2027-03-01', endDate: '2027-06-30', templates: {}, items: [line('a', 1), line('b', 2)],
    }, 'cy'))
    expect(repeatsOf(await only(TUE), await db.cycles.toArray())?.pattern).toBe('Semester')
    await setRepeat(await only(TUE), null).saved
    expect(await labels(week(1))).toEqual([])
    expect(await labels(week(1, WED))).toEqual(['Lecture@600'])
  })
  it('can end on a date, and holidays still pause it', async () => {
    await addRepeat(at(TUE), 1, [1, 2])
    await setRepeatEnd(await only(TUE), week(2))
    expect(await labels(week(2))).toEqual(['Gym@1080'])
    expect(await labels(week(2, WED))).toEqual([])
    await change('', null, (tx) => tx.add('events', { title: 'Break', kind: 'holiday', startDate: week(1), endDate: week(1) }))
    expect(await labels(week(1))).toEqual([])
    expect(await labels(week(1, WED))).toEqual(['Gym@1080'])
    await setRepeatEnd(await only(TUE), null)
    expect(await labels(week(8))).toEqual(['Gym@1080'])
  })
})

it('places a to-do in the first gap of the days shown', async () => {
  const a = { id: 'a', title: 'Essay', defaultLength: 120 } as Activity
  await addBlock({ ...at(TUE, 1200), lengthMin: 540 })
  const step = await placeEarliest(a, [TUE, WED], { date: TUE, minute: 1090 }, 480)
  expect(step!.message).toBe('Added Essay: Tomorrow, 8am')
  expect(await labels(WED)).toEqual(['Essay@480'])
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
        const { id, step } = await move(b, addDays(b.date, pick(7) - 3), 480 + 60 * pick(14))
        steps.push(step)
        if (id !== b.id && pick(2)) steps.push(await applyFromNow(b.id, false, id))
      } else if (i % 4 === 2) steps.push(await setRepeat(b, pick(2) ? { weeks: 1 + pick(3), days: [(new Date(`${b.date}T00:00:00Z`).getUTCDay() + 6) % 7] } : null).saved)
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
