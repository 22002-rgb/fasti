import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { todoGroups } from '../shared/activities'
import { byId, doneIn, fit, landsAt, minutesFor, reorder, shift, withParts } from '../shared/groups'
import { finishedTasks } from '../shared/review'
import type { Activity, Block, Part, Tab, Template } from '../shared/records'
import { addBlock, blockFrom, changeBlock, finishEarly, setActivityDone, setDone } from '../src/data/blocks'
import { alignSteps, db } from '../src/data/db'
import { moveBefore, putInside, setPart, takeOut } from '../src/data/groups'
import { blocksOn, undo } from '../src/data/store'

const TODAY = '2027-03-10'
const base = { updatedAt: 1, deletedAt: null }
const act = (id: string, kind: Activity['kind'] = 'routine', more: Partial<Activity> = {}) =>
  ({ ...base, id, title: id, kind, tabId: kind, dueDate: null, doneAt: null, star: null, ...more }) as Activity
const part = (id: string, min: number, done = false): Part => ({ id, label: id, min, done })
const mins = (parts?: Part[]) => (parts ?? []).map((p) => `${p.id} ${p.min}${p.done ? ' done' : ''}`)
const block = (more: Partial<Block> = {}) => ({ ...base, id: 'b', date: TODAY, startMin: 420, lengthMin: 45, label: 'Morning', activityId: 'Morning', done: false, ...more }) as Block
const all = (...a: Activity[]) => byId(a)
const three = [act('Stretch'), act('Breakfast'), act('Sun')]
const morning = act('Morning', 'routine', { parts: ['Stretch', 'Breakfast', 'Sun'] })

describe('the time inside a block', () => {
  it('always fills it exactly, in the proportions there were', () => {
    const parts = [part('a', 15), part('b', 30), part('c', 15)]
    expect(mins(fit(parts, 120))).toEqual(['a 30', 'b 60', 'c 30'])
    expect(mins(fit(parts, 45))).toEqual(['a 10', 'b 25', 'c 10'])
    expect(mins(fit(parts, 15))).toEqual(['a 5', 'b 5', 'c 5'])
    for (let n = 1; n <= 9; n++)
      for (let total = 15; total <= 600; total += 15) {
        const got = fit(Array.from({ length: n }, (_, i) => part(`${i}`, 5 + i * 20)), total).map((p) => p.min)
        expect(got.reduce((a, b) => a + b, 0)).toBeCloseTo(total)
        expect(Math.min(...got)).toBeGreaterThan(0)
      }
  })
  it('does not change when they are moved about', () => {
    const parts = [part('a', 15), part('b', 30), part('c', 15)]
    expect(mins(reorder(parts, 0, 2))).toEqual(['b 30', 'c 15', 'a 15'])
    expect(mins(reorder(parts, 2, 0))).toEqual(['c 15', 'a 15', 'b 30'])
    expect(mins(shift(parts, 0, 11))).toEqual(['a 25', 'b 20', 'c 15'])
    expect(mins(shift(parts, 0, 500))).toEqual(['a 35', 'b 10', 'c 15'])
    expect(mins(shift(parts, 1, -500))).toEqual(['a 15', 'b 10', 'c 35'])
  })
})

describe('a block of a group', () => {
  it('follows its group until it is done', () => {
    const now = all(morning, ...three)
    expect(landsAt(morning, now)).toBe(45)
    expect(mins(withParts(block(), now).parts)).toEqual(['Stretch 15', 'Breakfast 15', 'Sun 15'])
    const saved = block({ parts: [part('Sun', 25, true), part('Stretch', 10), part('Breakfast', 10)] })
    const without = all({ ...morning, parts: ['Stretch', 'Sun'] }, ...three)
    expect(mins(withParts(saved, without).parts)).toEqual(['Sun 30 done', 'Stretch 15'])
    expect(withParts({ ...saved, done: true }, without).parts).toHaveLength(3)
    expect(withParts(saved, all({ ...morning, parts: [] }, ...three)).parts).toBeUndefined()
  })
  it('leaves out what is finished for good, and a project does not unfold', () => {
    expect(landsAt(morning, all(morning, act('Stretch', 'task', { doneAt: 1 }), three[1], three[2]))).toBe(30)
    const site = act('Site', 'project', { parts: ['Stretch'] })
    expect(landsAt(site, all(site, ...three))).toBe(15)
    expect(withParts(block({ activityId: 'Site' }), all(site, ...three)).parts).toBeUndefined()
  })
  it('counts toward a goal by whichever tasks are for it', () => {
    const b = block({ lengthMin: 60, parts: [part('Stretch', 20, true), part('Breakfast', 40)] })
    expect(minutesFor(b, new Set(['Stretch']))).toEqual({ done: 20, left: 0 })
    expect(minutesFor(b, new Set(['Breakfast']))).toEqual({ done: 0, left: 40 })
    // Never twice, when the group is for the goal as well.
    expect(minutesFor(b, new Set(['Morning', 'Stretch']))).toEqual({ done: 0, left: 60 })
    // The review counts what is ticked, and the whole block once that is.
    const week = (x: Block) => [doneIn(x), finishedTasks([morning, ...three], [x], TODAY, TODAY, () => TODAY)]
    expect(week(b)).toEqual([20, [{ label: 'Stretch', times: 1, minutes: 20 }]])
    expect(week({ ...b, done: true })).toEqual([60, [{ label: 'Morning', times: 1, minutes: 60 }]])
  })
})

it('shows what is inside a group only there, unless it is due', () => {
  const tabs = [{ ...base, id: 'routine', name: 'Routines', order: 0, kind: 'routine' }, { ...base, id: 'task', name: 'To-do', order: 1, kind: 'task' }] as Tab[]
  const list = todoGroups([{ ...morning, parts: [...morning.parts!, 'Form', 'Post'] }, ...three, act('Form', 'task', { dueDate: TODAY }), act('Post', 'task')], tabs, [], TODAY, 600)
  expect(list.lists.map((l) => l.rows.map((a) => a.id))).toEqual([['Morning'], ['Form']])
})

describe('on the day', () => {
  beforeEach(() => Promise.all([db.blocks, db.cycles, db.activities, db.prefs, db.templates].map((t) => t.clear())))
  const put = (...a: Activity[]) => db.activities.bulkPut(a.map((x) => ({ ...x, dirty: 0 as const })))
  const first = async () => (await blocksOn(TODAY))[0]
  const place = async () => {
    await put(morning, ...three)
    await addBlock(blockFrom(morning, TODAY, 420, 45))
  }
  it('is stretched and rearranged, and each change undone', async () => {
    await place()
    await changeBlock(await first(), { lengthMin: 90 }, 'Changed')
    expect(mins((await first()).parts)).toEqual(['Stretch 30', 'Breakfast 30', 'Sun 30'])
    const step = await changeBlock(await first(), { parts: reorder((await first()).parts!, 2, 0) }, 'Changed')
    expect(mins((await first()).parts)).toEqual(['Sun 30', 'Stretch 30', 'Breakfast 30'])
    expect((await first()).lengthMin).toBe(90)
    await undo(step!)
    expect(mins((await first()).parts)).toEqual(['Stretch 30', 'Breakfast 30', 'Sun 30'])
  })
  it('is done once everything inside is, and the other way round', async () => {
    await place()
    for (const p of (await first()).parts!) {
      expect((await first()).done).toBe(false)
      await setPart(await first(), p, true)
    }
    expect((await first()).done).toBe(true)
    await setPart(await first(), (await first()).parts![0], false)
    expect([(await first()).done, mins((await first()).parts)[0]]).toEqual([false, 'Stretch 15'])
    await setDone(await first(), true)
    expect((await first()).parts!.every((p) => p.done)).toBe(true)
  })
  it('finishes a to-do inside, and is ticked when that is', async () => {
    await put(morning, act('Stretch', 'task'), three[1], three[2])
    await addBlock(blockFrom(morning, TODAY, 420, 45))
    const done = async () => (await db.activities.get('Stretch'))!.doneAt !== null
    await setPart(await first(), (await first()).parts![0], true)
    expect(await done()).toBe(true)
    await setActivityDone((await db.activities.get('Stretch'))!, false, TODAY)
    expect([await done(), (await first()).parts![0].done]).toEqual([false, false])
    await setActivityDone((await db.activities.get('Stretch'))!, true, TODAY)
    expect((await first()).parts![0].done).toBe(true)
  })
  it('keeps everything inside when finished early', async () => {
    await place()
    await finishEarly(await first(), undefined, 435)
    expect([(await first()).lengthMin, mins((await first()).parts)]).toEqual([15, ['Stretch 5 done', 'Breakfast 5 done', 'Sun 5 done']])
  })
  it('comes round in a repeat, changed for one day alone', async () => {
    await put(morning, ...three)
    await db.templates.put({ ...base, id: 't', name: 'Uni', dirty: 0, items: [{ id: 'i', startMin: 420, lengthMin: 60, label: 'Morning', activityId: 'Morning' }] } as Template & { dirty: 0 })
    await db.prefs.put({ ...base, id: 'rule|r', dirty: 0, value: { id: 'r', typeId: 't', unit: 'week', every: 1, dates: [TODAY], until: null, made: 1 } })
    expect(mins((await first()).parts)).toEqual(['Stretch 20', 'Breakfast 20', 'Sun 20'])
    await setPart(await first(), (await first()).parts![0], true)
    expect(mins((await first()).parts)[0]).toBe('Stretch 20 done')
    expect(mins((await blocksOn('2027-03-17'))[0].parts)[0]).toBe('Stretch 20')
  })
  it('is made, reordered and emptied in Tasks, and undone', async () => {
    const tab = { ...base, id: 'routine', name: 'Routines', order: 0, kind: 'routine' } as Tab
    await put(act('Evening'), three[0])
    const evening = async () => (await db.activities.get('Evening'))!
    const step = await putInside(await evening(), { title: 'Read' }, tab)
    const read = (await db.activities.filter((a) => a.title === 'Read').first())!
    expect([(await evening()).parts, read.kind]).toEqual([[read.id], 'routine'])
    await putInside(await evening(), { id: 'Stretch', title: 'Stretch' }, tab)
    await moveBefore(await evening(), three[0], read)
    expect((await evening()).parts).toEqual(['Stretch', read.id])
    await takeOut(await evening(), three[0])
    expect((await evening()).parts).toEqual([read.id])
    await undo(step!)
    expect((await evening()).parts).toBeUndefined()
    expect((await db.activities.get(read.id))!.deletedAt).not.toBeNull()
  })
})

it('makes a task of each step on an older checklist, the same on every device and only once', async () => {
  await Promise.all([db.tabs.clear(), db.activities.clear()])
  await db.tabs.bulkPut([{ id: 'p', name: 'Projects', order: 0, kind: 'project' }, { id: 't', name: 'To-do', order: 1, kind: 'task' }].map((t) => ({ ...base, ...t, dirty: 0 }) as never))
  await db.activities.put({ ...act('Essay', 'project', { tabId: 'p', updatedAt: 7 }), checklist: [{ id: '1', text: 'Outline', done: true }, { id: '2', text: 'Draft', done: false }], dirty: 0 })
  await alignSteps()
  const now = async () => (await db.activities.toArray()).map((a) => [a.id, a.title, a.kind, a.doneAt, a.parts, a.updatedAt])
  const after = [['Essay', 'Essay', 'project', null, ['Essay-1', 'Essay-2'], 8], ['Essay-1', 'Outline', 'task', 1, undefined, 7], ['Essay-2', 'Draft', 'task', null, undefined, 7]]
  expect(await now()).toEqual(after)
  await alignSteps()
  expect(await now()).toEqual(after)
})
