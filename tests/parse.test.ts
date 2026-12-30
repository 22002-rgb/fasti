import { describe, expect, it } from 'vitest'
import { dayFor, parse, type Part, readDay, readLength, readDays, readEvery, readRemind, readTime } from '../shared/parse'
import type { Tab } from '../shared/records'
import { remindLabel } from '../shared/schedule'
import { dayLabel, formatLength, formatTime } from '../shared/time'

const tab = (id: string, name: string): Tab => ({ id, name, order: 0, kind: 'task', updatedAt: 0, deletedAt: null })
const tabs = [tab('must', 'Must do'), tab('should', 'Should do'), tab('culture', 'Culture')]
// A Tuesday.
const read = (text: string, ...ignore: Part[]) => parse(text, { today: '2026-12-29', tabs, ignore: new Set(ignore) })
const h = (hour: number, minute = 0) => hour * 60 + minute

describe('typed boxes', () => {
  const all = <T,>(f: (t: string) => T, texts: string[]) => texts.map(f)
  it('read times', () => {
    expect(all(readTime, ['6pm', '18:30', '1830', '6.15 am', '9', '6', 'noon', 'midnight', '12:30', '1am', ' At 7pm ']))
      .toEqual([h(18), h(18, 30), h(18, 30), h(6, 15), h(9), h(18), h(12), h(24), h(12, 30), h(25), h(19)])
    expect(all(readTime, ['', 'soon', '25:00', '6:75', '13pm'])).toEqual(Array(5).fill(undefined))
  })
  it('read lengths, to the nearest quarter', () => {
    expect(all((t) => readLength(t), ['45m', '1h 30m', '1h30', '1:30', '1.5h', '90', '2', '20m', '1 hour', '5m'])).toEqual([45, 90, 90, 90, 90, 90, 120, 15, 60, 15])
    expect(all((t) => readLength(t), ['', '0', 'long', '30h'])).toEqual(Array(4).fill(undefined))
  })
  it('read days', () => {
    const day = (t: string) => readDay(t, '2026-12-29')
    expect(all(day, ['fri', 'tomorrow', '12 march', 'Fri 5 Mar', '3/2', '1 jan 2028'])).toEqual(
      ['2027-01-01', '2026-12-30', '2027-03-12', '2027-03-05', '2027-02-03', '2028-01-01'])
    expect(all(day, ['', 'essay fri', 'someday'])).toEqual(Array(3).fill(undefined))
    expect(readDay('14 dec', '2026-12-29', true)).toBe('2026-12-14')
  })
  it('read several days at once', () => {
    // 1 January 2027 is a Friday.
    const days = (t: string) => readDays(t, '2027-01-01')
    expect(days('next 13 days')).toHaveLength(13)
    expect(days('next 13 days')!.at(-1)).toBe('2027-01-13')
    expect(days('10 days from 5 jan')!.slice(0, 1).concat(days('10 days from 5 jan')!.slice(-1))).toEqual(['2027-01-05', '2027-01-14'])
    for (const t of ['sat sun', 'every sat and sun', 'Saturday, Sunday', 'weekends']) expect(days(t)).toEqual(['2027-01-02', '2027-01-03'])
    expect(days('weekdays')).toEqual(['2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'])
    for (const t of ['12 to 14 march', '12-14 march', '12 march to 14 march']) expect(days(t)).toEqual(['2027-03-12', '2027-03-13', '2027-03-14'])
    expect(days('3 may, 9 may and 12 may')).toEqual(['2027-05-03', '2027-05-09', '2027-05-12'])
    expect(days('tomorrow')).toEqual(['2027-01-02'])
    for (const t of ['sometimes', '0 days', '900 days', '14 march to 12 march']) expect(days(t)).toBeUndefined()
  })
  it('read how often', () => {
    const e = (unit: string, every: number) => ({ unit, every })
    expect(all(readEvery, ['every 3 weeks', 'fortnightly', 'monthly', '10 days', 'every other day', 'every third week', 'yearly', 'once'])).toEqual([
      e('week', 3), e('week', 2), e('month', 1), e('day', 10), e('day', 2), e('week', 3), e('month', 12), null,
    ])
    expect(all(readEvery, ['sometimes', '0 weeks', 'every blue moon'])).toEqual(Array(3).fill(undefined))
  })
  it('read back what they show', () => {
    for (const m of [0, 10, 90, 1440, -1]) expect(readRemind(remindLabel(m))).toBe(m)
    for (const d of ['2026-12-28', '2026-12-29', '2026-12-30', '2027-03-05', '2028-02-29']) expect(readDay(dayLabel(d, '2026-12-29'), '2026-12-29', true)).toBe(d)
    for (let m = 300; m < 1740; m += 15) expect(readTime(formatTime(m))).toBe(m)
    for (let m = 15; m < 1440; m += 15) expect(readLength(formatLength(m))).toBe(m)
  })
  it('read reminders', () => {
    expect(all(readRemind, ['10', '10m before', '1h', '1 day', '0', 'none', 'start'])).toEqual([10, 10, 60, 1440, 0, -1, 0])
    expect(all(readRemind, ['', 'later', '3 days'])).toEqual(Array(3).fill(undefined))
  })
})

describe('quick add', () => {
  it.each([
    ['submit form fri', { title: 'submit form', date: '2027-01-01' }],
    ['gym 6pm 1h', { title: 'gym', startMin: h(18), lengthMin: 60 }],
    ['gym at 6pm for 1h 30m tomorrow', { title: 'gym', startMin: h(18), lengthMin: 90, date: '2026-12-30' }],
    ['read #culture', { title: 'read', tabId: 'culture' }],
    ['Lunch with Ana 12:30', { title: 'Lunch with Ana', startMin: h(12, 30) }],
    ['shift 6-7pm', { title: 'shift', startMin: h(18), lengthMin: 60 }],
    ['class 11-1pm', { title: 'class', startMin: h(11), lengthMin: 120 }],
    ['work 10am-12', { title: 'work', startMin: h(10), lengthMin: 120 }],
    ['work from 9:30-11', { title: 'work', startMin: h(9, 30), lengthMin: 90 }],
    ['dinner 6:30', { title: 'dinner', startMin: h(18, 30) }],
    ['run 06:30', { title: 'run', startMin: h(6, 30) }],
    ['call mum at 6', { title: 'call mum', startMin: h(18) }],
    ['film 1am', { title: 'film', startMin: h(25) }],
    ['bed midnight', { title: 'bed', startMin: h(24) }],
    ['essay due 12 may', { title: 'essay', date: '2027-05-12' }],
    ['essay may 12th 2h', { title: 'essay', date: '2027-05-12', lengthMin: 120 }],
    ['rent 3/2', { title: 'rent', date: '2027-02-03' }],
    ['trip in 2 weeks', { title: 'trip', date: '2027-01-12' }],
    ['plan next week', { title: 'plan', date: '2027-01-04' }],
    ['tax next fri', { title: 'tax', date: '2027-01-08' }],
    ['brunch sat 11am', { title: 'brunch', date: '2027-01-02', startMin: h(11) }],
    ['piano half an hour', { title: 'piano', lengthMin: 30 }],
    ['essay 1h30', { title: 'essay', lengthMin: 90 }],
  ])('%s', (text, expected) => {
    expect(read(text)).toEqual({ date: null, startMin: null, lengthMin: null, tabId: null, ...expected })
  })

  it.each([
    'read 1984', '5k run', 'meet May', 'buy sun cream', 'look at 3 flats', 'chapters 2-3', '1/2 marathon', 'open 24/7 gym',
    'fix issue #42', 'sat nav update', 'version 2.10', 'email Tom', 'watch Friday’s match', 'every month review', 'covid-19 test',
    'monument photos', 'read pages 10 to 12', '50% off shoes', 'math 13pm',
  ])('leaves "%s" alone', (text) => {
    expect(read(text)).toEqual({ title: text, date: null, startMin: null, lengthMin: null, tabId: null })
  })

  it('gives the words back when a part is switched off', () => {
    expect(read('friday night dinner 7pm', 'date')).toMatchObject({ title: 'friday night dinner', date: null, startMin: h(19) })
    expect(read('friday night dinner 7pm', 'date', 'time').title).toBe('friday night dinner 7pm')
  })

  it('picks the day a time lands on', () => {
    const day = (text: string, minute: number) => dayFor(read(text), '2026-12-29', minute)
    expect(day('gym 6pm', h(9))).toBe('2026-12-29')
    expect(day('gym 6pm', h(19))).toBe('2026-12-30')
    expect(day('gym today 6pm', h(19))).toBe('2026-12-29')
    expect(day('swim tue 7am', h(9))).toBe('2027-01-05')
    expect(day('buy milk', h(9))).toBe(null)
  })
})
