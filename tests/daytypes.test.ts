import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { anchors, type DayRule, type Every, ruleLabel, runsOn } from '../shared/daytypes'
import type { Template } from '../shared/records'
import { addDays } from '../shared/time'
import { changeBlock, setDone } from '../src/data/blocks'
import { deleteType, endRule, newType, saveType, setDays } from '../src/data/days'
import { alignPatterns, db } from '../src/data/db'
import { blocksOn, change, dayOn, undo } from '../src/data/store'

const TUE = '2027-03-02'
const on = (n: number) => addDays(TUE, n)
const rule = (e: Every, ...dates: string[]): DayRule => ({ id: 'r', typeId: 't', until: null, made: 1, ...e, dates })
const days = (r: DayRule, n = 100) => Array.from({ length: n }, (_, i) => on(i)).filter((d) => runsOn(r, d))

describe('how often days come round', () => {
  it('every day, week or few weeks, from the days it was set on', () => {
    expect(days(rule({ unit: 'week', every: 2 }, TUE, on(1)), 30)).toEqual([TUE, on(1), on(14), on(15), on(28), on(29)])
    expect(days(rule({ unit: 'day', every: 10 }, on(3)), 30)).toEqual([on(3), on(13), on(23)])
    expect(days({ ...rule({ unit: 'week', every: 1 }, TUE), until: on(7) })).toEqual([TUE, on(7)])
  })
  it('every month, by date or by weekday, with short months in mind', () => {
    const r = rule({ unit: 'month', every: 1, by: 'date' }, '2027-03-31')
    expect(days(r)).toEqual(['2027-03-31', '2027-04-30', '2027-05-31'])
    // The second Tuesday, then the last one.
    expect(days(rule({ unit: 'month', every: 1, by: 'weekday' }, '2027-03-09'))).toEqual(['2027-03-09', '2027-04-13', '2027-05-11', '2027-06-08'])
    expect(days(rule({ unit: 'month', every: 1, by: 'weekday' }, '2027-03-30'))).toEqual(['2027-03-30', '2027-04-27', '2027-05-25'])
    expect(days(rule({ unit: 'month', every: 2, by: 'date' }, '2027-03-14'))).toEqual(['2027-03-14', '2027-05-14'])
  })
  it('keeps one of each and says it in words', () => {
    const week: Every = { unit: 'week', every: 1 }
    expect(anchors([on(4), on(5), on(11), on(12)], week)).toEqual([on(4), on(5)])
    const say = (e: Every, ...d: string[]) => ruleLabel({ ...e, dates: d })
    expect(say(week, on(4), on(5))).toBe('Every Sat and Sun')
    expect(say(week, ...[6, 7, 8, 9, 10].map(on))).toBe('Weekdays')
    expect(say({ unit: 'week', every: 2 }, TUE, on(2))).toBe('Every 2 weeks on Tue and Thu')
    expect(say({ unit: 'month', every: 1, by: 'date' }, '2027-03-14', '2027-03-22')).toBe('Every month on the 14th and 22nd')
    expect(say({ unit: 'month', every: 1, by: 'weekday' }, '2027-03-16')).toBe('Every month on the third Tue')
  })
})

describe('types of day', () => {
  const WEEKLY: Every = { unit: 'week', every: 1 }
  const type = async (id: string) => (await db.templates.get(id)) as Template
  const labels = async (d: string) => (await blocksOn(d)).map((b) => `${b.label}@${b.startMin}${b.done ? ' done' : ''}`)
  const rules = async () => (await db.prefs.toArray()).filter((p) => p.deletedAt === null && p.id.startsWith('rule|')).map((p) => p.value as DayRule)
  beforeEach(async () => {
    await Promise.all([db.blocks, db.cycles, db.events, db.templates, db.activities, db.prefs].map((t) => t.clear()))
    await newType('Uni day', [{ id: 'lec', startMin: 600, lengthMin: 120, label: 'Lecture', activityId: null }], 'uni')
    await newType('Rest day', [{ id: 'walk', startMin: 600, lengthMin: 60, label: 'Walk', activityId: null }], 'rest')
  })

  it('fall on just the days picked, and undo', async () => {
    const step = await setDays([TUE, on(1), on(5)], await type('uni'), null, null, TUE)
    expect([await labels(TUE), await labels(on(5)), await labels(on(7))]).toEqual([['Lecture@600'], ['Lecture@600'], []])
    expect((await dayOn(TUE)).type?.name).toBe('Uni day')
    await undo(step!)
    expect(await labels(TUE)).toEqual([])
  })
  it('come round, with a day picked by hand winning and going back on its own', async () => {
    await setDays([TUE], await type('uni'), WEEKLY, null, TUE)
    await setDays([on(7)], await type('rest'), null, null, TUE)
    expect([await labels(on(7)), await labels(on(14))]).toEqual([['Walk@600'], ['Lecture@600']])
    await setDays([on(14)], null, null, null, TUE)
    expect(await labels(on(14))).toEqual([])
    await setDays([on(7), on(14)], await type('uni'), null, null, TUE)
    expect([await labels(on(7)), await labels(on(14))]).toEqual([['Lecture@600'], ['Lecture@600']])
    expect((await db.prefs.toArray()).filter((p) => p.id.startsWith('kind|') && p.deletedAt === null)).toEqual([])
  })
  it('let the latest rule win, and drop one it covers completely', async () => {
    await setDays([TUE], await type('uni'), WEEKLY, null, TUE)
    await setDays([TUE], await type('rest'), { unit: 'week', every: 2 }, null, TUE)
    expect([await labels(TUE), await labels(on(7)), await labels(on(14))]).toEqual([['Walk@600'], ['Lecture@600'], ['Walk@600']])
    expect(await rules()).toHaveLength(2)
    await setDays([TUE], await type('rest'), WEEKLY, null, TUE)
    expect((await rules()).map((r) => r.typeId)).toEqual(['rest'])
  })
  it('stop from today without touching the days before', async () => {
    await setDays([TUE], await type('uni'), WEEKLY, null, TUE)
    const [r] = await rules()
    await endRule(r, on(10))
    expect([await labels(on(7)), await labels(on(14))]).toEqual([['Lecture@600'], []])
  })
  it('pause for holidays, unless a day there was picked', async () => {
    await change('', null, (tx) => tx.add('events', { title: 'Break', kind: 'holiday', startDate: on(5), endDate: on(16) }))
    await setDays([TUE], await type('uni'), WEEKLY, null, TUE)
    expect([await labels(on(7)), await labels(on(21))]).toEqual([[], ['Lecture@600']])
    await setDays([on(8)], await type('rest'), WEEKLY, null, TUE)
    expect([await labels(on(8)), await labels(on(15)), await labels(on(22))]).toEqual([['Walk@600'], [], ['Walk@600']])
  })
  it('take changes made to one day with them when the type goes, and bring back the plan with it', async () => {
    await setDays([TUE, on(1)], await type('uni'), null, null, TUE)
    await changeBlock((await blocksOn(TUE))[0], { startMin: 900 }, 'Moved')
    await setDone((await blocksOn(on(1)))[0], true)
    await setDays([TUE, on(1)], await type('rest'), null, null, TUE)
    expect([await labels(TUE), await labels(on(1))]).toEqual([['Walk@600'], ['Lecture@600 done']])
    await setDays([TUE], await type('uni'), null, null, TUE)
    expect(await labels(TUE)).toEqual(['Lecture@600'])
  })
  it('change everywhere at once, and clear away when deleted', async () => {
    await setDays([TUE], await type('uni'), WEEKLY, null, TUE)
    const t = await type('uni')
    await saveType(t, { items: [{ ...t.items[0], startMin: 660 }] }, TUE)
    expect(await labels(on(7))).toEqual(['Lecture@660'])
    const step = await deleteType(await type('uni'), TUE)
    expect([await labels(on(7)), (await rules()).length]).toEqual([[], 0])
    await undo(step!)
    expect(await labels(on(7))).toEqual(['Lecture@660'])
  })
  it('take over from day templates set in a semester, on the same days', async () => {
    const line = { id: 'sem', week: 1, weekday: 0, startMin: 480, lengthMin: 60, label: 'Seminar', activityId: null, from: null, until: null }
    await change('', null, (tx) => tx.add('cycles', {
      name: 'Semester 1', weeks: 2, startDate: '2027-03-01', endDate: '2027-05-30', items: [line], templates: { '0-1': 'uni', '1-1': 'rest', '0-3': 'uni' },
    }, 'cy'))
    // A one-off changed before the move keeps its place.
    await db.blocks.put({ id: `t:cy:lec:${on(14)}`, date: on(14), startMin: 900, lengthMin: 120, label: 'Lecture', activityId: null, done: false, updatedAt: 1, deletedAt: null, dirty: 0 })
    await alignPatterns()
    expect([await labels(TUE), await labels(on(2)), await labels(on(7)), await labels(on(14)), await labels(on(100))])
      .toEqual([['Lecture@600'], ['Lecture@600'], ['Walk@600'], ['Lecture@900'], []])
    expect(await labels(on(6))).toEqual(['Seminar@480'])
    const before = await rules()
    await alignPatterns()
    expect(await rules()).toEqual(before)
  })
})
