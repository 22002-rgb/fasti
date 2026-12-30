import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { bestRun, type Daily, isStarred, keptDays, mustsOn, runOf, scoreOn, starOn, untimed } from '../shared/daily'
import type { Reading } from '../shared/books'
import type { Activity, Block, Checkin, Vow } from '../shared/records'
import { addDays } from '../shared/time'
import { addBlock, earlyEnd, finishEarly } from '../src/data/blocks'
import { placeAll, setHabit, setKept } from '../src/data/daily'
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
  ({ vows: [], activities: [], books: [], dayOf, ...more, kept: keptDays(more.ticks ?? [], more.blocks ?? []) })
const ids = (d: string, x: Daily) => mustsOn(d, TODAY, x).map((m) => `${m.id}${m.activity && starOn(m.activity, d, TODAY, x)!.late ? ' late' : ''}`)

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
  const run = (v: Vow, ticks: Checkin[]) => runOf(v, TODAY, daily({ vows: [v], ticks }))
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
    const x = daily({ vows, ticks: [...both(1), ...both(2), tick('games', ago(3)), ...both(4), ...both(5), ...both(6)] })
    expect(bestRun([6, 5, 4, 3, 2, 1, 0].map((n) => scoreOn(ago(n), TODAY, x)))).toBe(3)
    expect(bestRun([scoreOn(TODAY, TODAY, daily({}))])).toBe(0)
  })
})

describe('a few times a week', () => {
  // A Wednesday, with its week from the 8th.
  const gym = (times: number) => act('Gym', 'routine', { star: '2027-02-01', starTimes: times })
  const at3 = (...ticks: string[]) => daily({ activities: [gym(3)], ticks: ticks.map((d) => tick('Gym', d)) })
  it('counts the week, and wants nothing more once it is met', () => {
    expect(starOn(gym(3), TODAY, TODAY, at3('2027-03-08', '2027-03-07'))).toMatchObject({ met: false, week: { done: 1, of: 3 } })
    expect(starOn(gym(3), TODAY, TODAY, at3('2027-03-08', TODAY))).toMatchObject({ kept: true, met: true, week: { done: 2, of: 3 } })
    expect(starOn(gym(2), TODAY, TODAY, daily({ ...at3(), activities: [gym(2)], ticks: ['2027-03-08', '2027-03-09'].map((d) => tick('Gym', d)) }))).toMatchObject({ kept: false, met: true })
  })
  it('becomes a must only when every day left is needed', () => {
    expect([8, 9, 10, 11].map((d) => ids(`2027-03-${String(d).padStart(2, '0')}`, at3()).length)).toEqual([0, 0, 0, 0])
    const past = daily({ activities: [gym(3)], ticks: [tick('Gym', '2027-03-01')] })
    expect(['2027-03-05', '2027-03-06', '2027-03-07'].map((d) => ids(d, past))).toEqual([[], ['Gym'], ['Gym']])
    const kept = daily({ activities: [gym(3)], ticks: ['2027-03-01', '2027-03-06', '2027-03-07'].map((d) => tick('Gym', d)) })
    expect(['2027-03-06', '2027-03-07'].map((d) => scoreOn(d, TODAY, kept))).toMatchObject([{ done: 1, total: 1 }, { done: 1, total: 1 }])
  })
  it('is spread over the week when given times', () => {
    const week = Array.from({ length: 7 }, (_, i) => `2027-03-${String(8 + i).padStart(2, '0')}`)
    const days = (today: string, x: Daily, blocks: Block[] = []) => untimed(week, today, x, blocks).map((w) => Number(w.date.slice(8)))
    expect(days('2027-03-08', at3())).toEqual([8, 10, 12])
    expect(days('2027-03-10', at3('2027-03-08'))).toEqual([10, 12])
    expect(days('2027-03-10', at3('2027-03-08'), [{ ...base, id: 'b', activityId: 'Gym', date: '2027-03-12' } as Block])).toEqual([10])
  })
})

describe('what still needs a time', () => {
  const book = { id: 'b', title: 'Leopard', shelf: 'now', length: 300, startedOn: TODAY, finishBy: addDays(TODAY, 9), read: {}, time: {} } as unknown as Reading
  const on = (activityId: string, date: string) => ({ ...base, id: activityId + date, activityId, date } as Block)
  const want = (dates: string[], x: Daily, blocks: Block[] = [], behind = new Map<string, string>()) => untimed(dates, TODAY, x, blocks, behind).map((w) => `${w.id} ${w.date.slice(8)}${w.lengthMin ? ` ${w.lengthMin}` : ''}`)
  const next = addDays(TODAY, 1)
  it('is what is starred, behind for a goal, or to be read, and has no block', () => {
    const x = daily({ activities: [act('Essay', 'task', { star: ago(1) }), act('Piano', 'routine', { star: ago(1) }), act('Shop', 'task'), act('Notes', 'task')], books: [book] })
    expect(want([TODAY], x, [], new Map([['Notes', 'Thesis']]))).toEqual(['Essay 10', 'Piano 10', 'Notes 10', 'book|b 10 30'])
    expect(want([TODAY, next], x, [on('Essay', next), on('Piano', TODAY), on('book|b', TODAY)])).toEqual(['Piano 11', 'book|b 11 30'])
    expect(want([ago(1)], x)).toEqual([])
  })
})

describe('ticking', () => {
  beforeEach(() => Promise.all([db.blocks, db.cycles, db.checkins, db.vows, db.activities, db.prefs, db.templates].map((t) => t.clear())))
  const now = async () => {
    const [vows, activities, checkins, blocks] = await Promise.all([db.vows.toArray(), db.activities.toArray(), db.checkins.toArray(), db.blocks.toArray()])
    return { vows, activities, books: [], dayOf, kept: keptDays(checkins, blocks) } as Daily
  }
  const must = async (id: string) => (await db.activities.get(id))!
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
    await setKept(await must('Piano'), TODAY, true)
    await setHabit((await db.vows.get('games'))!, TODAY, true)
    expect(await score()).toBe(2)
    await setHabit((await db.vows.get('games'))!, TODAY, false)
    expect(await score()).toBe(1)
  })
  const put = (label: string, date: string, startMin: number, lengthMin: number, done = false) => addBlock({ date, startMin, lengthMin, label, activityId: label, done })
  const day = async () => (await blocksOn(TODAY)).map((b) => `${b.label} ${b.startMin}+${b.lengthMin}`)
  it('gives everything a time at once: the usual one, or the first open', async () => {
    await put('Gym', ago(7), 1080, 60, true)
    await put('Work', TODAY, 600, 180)
    const wants = [{ date: TODAY, id: 'Essay', title: 'Essay' }, { date: TODAY, id: 'Gym', title: 'Gym' }, { date: TODAY, id: 'book|b', title: 'Leopard', lengthMin: 30 }]
    const step = await placeAll(wants, { date: TODAY, minute: 587 }, { from: 360, to: 1380 })
    expect(await day()).toEqual(['Work 600+180', 'Essay 780+15', 'Leopard 795+30', 'Gym 1080+60'])
    await undo(step!)
    expect(await day()).toEqual(['Work 600+180'])
    // What does not fit is named, and a long one takes the longest gap there is.
    const late = await placeAll([...wants, { date: TODAY, id: 'x', title: 'Extra' }], { date: TODAY, minute: 1300 }, { from: 360, to: 1380 })
    expect(late!.message).toBe('Placed 2 things. No room for Leopard, Extra')
    await expect(placeAll(wants.slice(0, 1), { date: TODAY, minute: 1379 }, { from: 360, to: 1380 })).rejects.toThrow('No open time')
  })
  it('ends a block early and brings the next one forward, in one step', async () => {
    await put('Work', TODAY, 600, 120)
    await put('Gym', TODAY, 780, 60)
    const [work, gym] = await blocksOn(TODAY)
    expect([590, 601, 652, 653, 715].map((m) => earlyEnd(work, m))).toEqual([null, 615, 645, 660, null])
    const step = await finishEarly(work, gym, earlyEnd(work, 652)!)
    expect(await day()).toEqual(['Work 600+45', 'Gym 645+60'])
    expect((await blocksOn(TODAY))[0].done).toBe(true)
    await undo(step!)
    expect(await day()).toEqual(['Work 600+120', 'Gym 780+60'])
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
