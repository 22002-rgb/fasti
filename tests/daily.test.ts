import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { type Daily, isStarred, keptDays, mustsOn, runOf, scoreOn, wonRun } from '../shared/daily'
import type { Activity, Block, Checkin, Vow } from '../shared/records'
import { addDays } from '../shared/time'
import { addBlock } from '../src/data/blocks'
import { setKept } from '../src/data/daily'
import { alignVows, db } from '../src/data/db'
import { blocksOn, undo } from '../src/data/store'

const TODAY = '2027-03-10'
const ago = (n: number) => addDays(TODAY, -n)
const base = { updatedAt: 1, deletedAt: null }
const act = (id: string, kind: Activity['kind'], more: Partial<Activity> = {}) =>
  ({ ...base, id, title: id, kind, tabId: 't', dueDate: null, doneAt: null, star: null, ...more }) as Activity
const vow = (id: string, more: Partial<Vow> = {}): Vow => ({ ...base, id, name: id, times: [], startCount: 0, active: true, since: ago(30), ...more })
const tick = (vowId: string, date: string, state: Checkin['state'] = 'held', time = 0): Checkin => ({ ...base, id: `${vowId}|${date}|${time}`, vowId, date, time, state })
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)
const at = (d: string) => Date.parse(`${d}T12:00:00Z`)
const daily = (more: Partial<Daily> & { ticks?: Checkin[]; blocks?: Block[] }): Daily =>
  ({ vows: [], activities: [], dayOf, ...more, kept: keptDays(more.ticks ?? [], more.blocks ?? []) })
const ids = (d: string, x: Daily) => mustsOn(d, TODAY, x).map((m) => `${m.id}${m.late ? ' late' : ''}`)

describe('what a day must have', () => {
  it('is a starred routine every day from then on, and anything else on its day', () => {
    const x = daily({ activities: [act('Piano', 'routine', { star: ago(2) }), act('Essay', 'task', { star: TODAY }), act('Site', 'project', { star: addDays(TODAY, 2) }), act('Shop', 'task')] })
    expect(ids(ago(3), x)).toEqual([])
    expect(ids(ago(1), x)).toEqual(['Piano'])
    expect(ids(TODAY, x)).toEqual(['Essay', 'Piano'])
    expect(ids(addDays(TODAY, 1), x)).toEqual(['Piano'])
    expect(ids(addDays(TODAY, 2), x)).toEqual(['Piano', 'Site'])
  })
  it('holds on to what was not done, until it is', () => {
    const late = act('Essay', 'task', { star: ago(2) })
    expect(ids(TODAY, daily({ activities: [late] }))).toEqual(['Essay late'])
    const done = daily({ activities: [{ ...late, doneAt: at(ago(1)) }] })
    expect([ids(ago(2), done), ids(ago(1), done), ids(TODAY, done)]).toEqual([['Essay'], ['Essay'], []])
    expect([2, 1].map((n) => scoreOn(ago(n), TODAY, done).done)).toEqual([0, 1])
  })
  it('lets a project go after a session on or after its day', () => {
    const site = act('Site', 'project', { star: ago(1) })
    const x = daily({ activities: [site], blocks: [{ ...base, id: 'b', activityId: 'Site', date: ago(1), done: true } as Block] })
    expect(isStarred(site, x, TODAY)).toBe(false)
    expect(scoreOn(ago(1), TODAY, x)).toMatchObject({ done: 1, total: 1 })
    expect(isStarred(site, daily({ activities: [site] }), TODAY)).toBe(true)
  })
})

describe('days in a row', () => {
  const run = (v: Vow, ticks: Checkin[]) => runOf(mustsOn(TODAY, TODAY, daily({ vows: [v] }))[0], TODAY, daily({ vows: [v], ticks }))
  it('count today only once ticked, and stop at a day missed', () => {
    const ticks = [1, 2, 3, 5].map((n) => tick('games', ago(n)))
    expect(run(vow('games'), ticks)).toBe(3)
    expect(run(vow('games'), [...ticks, tick('games', TODAY)])).toBe(4)
    expect(run(vow('games'), [])).toBe(0)
  })
  it('add the count from before while it has not been broken since', () => {
    const v = vow('games', { since: ago(2), startCount: 40 })
    expect(run(v, [1, 2].map((n) => tick('games', ago(n))))).toBe(42)
    expect(run(v, [tick('games', ago(1))])).toBe(1)
    expect(run({ ...v, since: TODAY }, [])).toBe(40)
  })
  it('count days won, which need everything', () => {
    const vows = [vow('games'), vow('scrolling')]
    const both = (n: number) => [tick('games', ago(n)), tick('scrolling', ago(n))]
    expect(wonRun(TODAY, daily({ vows, ticks: [...both(1), ...both(2), tick('games', ago(3))] }))).toBe(2)
    expect(wonRun(TODAY, daily({ vows, ticks: [...both(0), ...both(1)] }))).toBe(2)
    expect(wonRun(TODAY, daily({}))).toBe(0)
  })
})

describe('ticking', () => {
  beforeEach(() => Promise.all([db.blocks, db.cycles, db.checkins, db.vows, db.activities, db.prefs, db.templates].map((t) => t.clear())))
  const now = async () => {
    const [vows, activities, checkins, blocks] = await Promise.all([db.vows.toArray(), db.activities.toArray(), db.checkins.toArray(), db.blocks.toArray()])
    return { vows, activities, dayOf, kept: keptDays(checkins, blocks) } as Daily
  }
  const must = async (id: string) => mustsOn(TODAY, TODAY, await now()).find((m) => m.id === id)!
  const score = async () => scoreOn(TODAY, TODAY, await now()).done
  it('finishes the block planned for it, and back again', async () => {
    await db.activities.put({ ...act('Piano', 'routine', { star: TODAY }), dirty: 0 })
    await addBlock({ date: TODAY, startMin: 600, lengthMin: 60, label: 'Piano', activityId: 'Piano', done: false })
    const step = await setKept(await must('Piano'), TODAY, true)
    expect([(await blocksOn(TODAY))[0].done, await score()]).toEqual([true, 1])
    await undo(step!)
    expect(await score()).toBe(0)
    await setKept(await must('Piano'), TODAY, true)
    await setKept(await must('Piano'), TODAY, false)
    expect([(await blocksOn(TODAY))[0].done, await score()]).toEqual([false, 0])
  })
  it('needs no block', async () => {
    await db.activities.put({ ...act('Piano', 'routine', { star: TODAY }), dirty: 0 })
    await db.vows.put({ ...vow('games'), dirty: 0 })
    for (const id of ['Piano', 'games']) await setKept(await must(id), TODAY, true)
    expect(await score()).toBe(2)
    await setKept(await must('games'), TODAY, false)
    expect(await score()).toBe(1)
  })
  it('carries a count over from several check-ins a day, once', async () => {
    const { since: _, ...old } = vow('games', { times: [480, 600], startCount: 12, updatedAt: 5 })
    await db.vows.put({ ...old, dirty: 0 })
    await db.checkins.bulkPut([tick('games', '2026-01-02', 'held', 480), tick('games', '2026-01-03', 'held', 600)].map((c) => ({ ...c, dirty: 0 as const })))
    await alignVows()
    const v = (await db.vows.get('games'))!
    expect([v.startCount, v.updatedAt, !!v.since]).toEqual([14, 6, true])
    await alignVows()
    expect((await db.vows.get('games'))!.updatedAt).toBe(6)
  })
})
