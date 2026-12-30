import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Cycle } from '../shared/records'
import { addDays } from '../shared/time'
import { addBlock, deleteFromNow, changeBlock, deleteBlock } from '../src/data/blocks'
import { db } from '../src/data/db'
import { blocksOn, change, dayOn, undo } from '../src/data/store'

// Monday 1 March 2027 starts week A. The lecture is on Tuesdays of week A.
const A = '2027-03-02'
const B = addDays(A, 7)
const A2 = addDays(A, 14)
const A3 = addDays(A, 28)
const lecture = {
  id: 'lec', week: 0, weekday: 1, startMin: 600, lengthMin: 120, label: 'Lecture',
  activityId: null, from: null, until: null,
}
const cycle: Omit<Cycle, 'id' | 'updatedAt' | 'deletedAt'> = {
  name: 'Semester', weeks: 2, startDate: '2027-03-01', endDate: '2027-06-30', items: [lecture], templates: {},
}
const labels = async (d: string) => (await blocksOn(d)).map((b) => `${b.label}@${b.startMin}`)

beforeEach(async () => {
  await Promise.all([db.blocks.clear(), db.cycles.clear(), db.events.clear(), db.templates.clear(), db.activities.clear()])
  await change('', null, (tx) => tx.add('cycles', cycle, 'cy'))
})

describe('a fortnightly lecture', () => {
  it('appears every second week, within its dates', async () => {
    expect(await labels(A)).toEqual(['Lecture@600'])
    expect(await labels(B)).toEqual([])
    expect(await labels(A2)).toEqual(['Lecture@600'])
    expect(await labels('2027-07-06')).toEqual([])
  })
  it('stays away in holidays, but a change to one date still wins', async () => {
    const [b] = await blocksOn(A3)
    await changeBlock(b, { startMin: 900 }, 'Moved')
    await change('', null, (tx) =>
      tx.add('events', { title: 'Break', kind: 'holiday', startDate: A2, endDate: A3 }))
    expect(await labels(A2)).toEqual([])
    expect(await labels(A3)).toEqual(['Lecture@900'])
  })
  it('changes just one, and undo brings the usual plan back', async () => {
    const [b] = await blocksOn(A)
    const step = await changeBlock(b, { startMin: 900 }, 'Moved')
    expect([await labels(A), await labels(A2)]).toEqual([['Lecture@900'], ['Lecture@600']])
    await undo(step!)
    expect(await labels(A)).toEqual(['Lecture@600'])
    const gone = await deleteBlock((await blocksOn(A))[0])
    expect(await labels(A)).toEqual([])
    await undo(gone!)
    expect(await labels(A)).toEqual(['Lecture@600'])
  })
  it('deletes all from now', async () => {
    const [b] = await blocksOn(A2)
    await deleteFromNow(b)
    expect([await labels(A), await labels(A2), await labels(A3)]).toEqual([['Lecture@600'], [], []])
  })
  it('refuses a block on top of it, and reports a clash rather than overlapping', async () => {
    const at = (date: string) => ({
      date, startMin: 630, lengthMin: 60, label: 'Tea', activityId: null, done: false,
    })
    await expect(addBlock(at(A))).rejects.toThrow('already there')
    await addBlock(at(B))
    await change('', null, (tx) => tx.patch('cycles', 'cy', { items: [lecture, { ...lecture, id: 'b', week: 1 }] }))
    const day = await dayOn(B)
    expect(day.blocks.map((b) => b.label)).toEqual(['Tea'])
    expect(day.clashes.map((b) => b.label)).toEqual(['Lecture'])
  })
})
