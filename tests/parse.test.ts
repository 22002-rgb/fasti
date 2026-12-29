import { describe, expect, it } from 'vitest'
import { dayFor, parse, type Part } from '../shared/parse'
import type { Tab } from '../shared/records'

const tab = (id: string, name: string): Tab => ({ id, name, order: 0, must: id === 'must', updatedAt: 0, deletedAt: null })
const tabs = [tab('must', 'Must do'), tab('should', 'Should do'), tab('culture', 'Culture')]
// A Tuesday.
const read = (text: string, ...ignore: Part[]) => parse(text, { today: '2026-12-29', tabs, ignore: new Set(ignore) })
const h = (hour: number, minute = 0) => hour * 60 + minute

describe('quick add', () => {
  it.each([
    ['submit form fri', { title: 'submit form', date: '2027-01-01' }],
    ['gym 6pm 1h', { title: 'gym', startMin: h(18), lengthMin: 60 }],
    ['gym at 6pm for 1h 30m tomorrow', { title: 'gym', startMin: h(18), lengthMin: 90, date: '2026-12-30' }],
    ['lecture tue 10am 2h every 2 weeks', { title: 'lecture', date: '2027-01-05', startMin: h(10), lengthMin: 120, repeat: { weeks: 2, days: null } }],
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
    ['swim every tue and thu 7am', { title: 'swim', startMin: h(7), repeat: { weeks: 1, days: [1, 3] } }],
    ['stretch every day 7am 15m', { title: 'stretch', startMin: h(7), lengthMin: 15, repeat: { weeks: 1, days: [0, 1, 2, 3, 4, 5, 6] } }],
    ['bins every other thursday 8pm', { title: 'bins', startMin: h(20), repeat: { weeks: 2, days: [3] } }],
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
    expect(read(text)).toEqual({ date: null, startMin: null, lengthMin: null, tabId: null, repeat: null, ...expected })
  })

  it.each([
    'read 1984', '5k run', 'meet May', 'buy sun cream', 'look at 3 flats', 'chapters 2-3', '1/2 marathon', 'open 24/7 gym',
    'fix issue #42', 'sat nav update', 'version 2.10', 'email Tom', 'watch Friday’s match', 'every month review', 'covid-19 test',
    'monument photos', 'read pages 10 to 12', '50% off shoes', 'math 13pm',
  ])('leaves "%s" alone', (text) => {
    expect(read(text)).toEqual({ title: text, date: null, startMin: null, lengthMin: null, tabId: null, repeat: null })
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
    expect(day('swim every tue 7am', h(9))).toBe('2027-01-05')
    expect(day('swim every tue 7pm', h(9))).toBe('2026-12-29')
    expect(day('buy milk', h(9))).toBe(null)
  })
})
