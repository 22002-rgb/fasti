import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { progress, record } from '../shared/campaigns'
import type { Activity, Block, Campaign, Checkin, Vow } from '../shared/records'
import { finishedTasks, habitDays, stillOpen } from '../shared/review'
import { blockNotices, remindDates } from '../shared/schedule'
import { addBlock, changeBlock, makeUsual, moveBlock, setRepeat } from '../src/data/blocks'
import { db } from '../src/data/db'
import { blocksOn, undo } from '../src/data/store'

const base = { updatedAt: 1, deletedAt: null }
const block = (id: string, more: Partial<Block> = {}): Block =>
  ({ ...base, id, date: '2027-03-02', startMin: 600, lengthMin: 60, label: id, activityId: null, ink: false, done: false, ...more })
const act = (id: string, more: Partial<Activity> = {}) =>
  ({ ...base, id, title: id, tabId: 's', kind: 'task', dueDate: null, doneAt: null, campaignId: null, ...more }) as Activity
const at = (s: string) => Date.parse(s)
const now = { date: '2027-03-02', minute: 720 }

describe('block reminders', () => {
  const send = (blocks: Block[], zone: string, from: string, to: string, usual?: number) =>
    blockNotices(blocks, zone, at(from), at(to), usual).map((n) => [new Date(n.at).toISOString(), n.title, n.body])
  it('come before the start, only when asked for, and not once finished', () => {
    expect(send([
      block('Dentist', { remind: 10 }), block('Lunch'), block('Off', { remind: null }), block('Start', { remind: 0 }),
      block('Done', { remind: 10, done: true }),
    ], 'UTC', '2027-03-02T00:00Z', '2027-03-03T00:00Z')).toEqual([
      ['2027-03-02T09:50:00.000Z', 'Dentist', 'In 10m · 10am to 11am'], ['2027-03-02T10:00:00.000Z', 'Start', 'Now · 10am to 11am'],
    ])
  })
  it('come for every block when there is a usual one, unless a block says never', () => {
    expect(send([
      block('Lunch'), block('Dentist', { remind: 60 }), block('Nap', { remind: -1 }), block('Done', { done: true }),
    ], 'UTC', '2027-03-02T00:00Z', '2027-03-03T00:00Z', 5).map((n) => n.slice(0, 2))).toEqual([
      ['2027-03-02T09:00:00.000Z', 'Dentist'], ['2027-03-02T09:55:00.000Z', 'Lunch'],
    ])
  })
  it('follow the time zone, late nights and clock changes', () => {
    expect(send([block('Late', { startMin: 1500, remind: 15 })], 'UTC', '2027-03-02T00:00Z', '2027-03-04T00:00Z'))
      .toEqual([['2027-03-03T00:45:00.000Z', 'Late', 'In 15m · 1am to 2am']])
    // Rome moves its clocks on the night before the 28th.
    expect(send([block('Trip', { date: '2027-03-28', remind: 1440 })], 'Europe/Rome', '2027-03-26T00:00Z', '2027-03-29T00:00Z'))
      .toEqual([['2027-03-27T09:00:00.000Z', 'Trip', 'Tomorrow · 10am to 11am']])
  })
  it('are found from every day that could hold one', () => {
    for (const zone of ['Pacific/Auckland', 'America/Los_Angeles', 'UTC'])
      for (const startMin of [300, 1000, 1725])
        for (const remind of [0, 120, 1440]) {
          const b = block('x', { startMin, lengthMin: 15, remind })
          const [n] = blockNotices([b], zone, at('2027-02-25T00:00Z'), at('2027-03-07T00:00Z'))
          expect(remindDates(zone, n.at - 1, n.at)).toContain(b.date)
        }
  })
  describe('are kept', () => {
    beforeEach(async () => {
      await Promise.all([db.blocks.clear(), db.cycles.clear(), db.activities.clear()])
      await addBlock({ date: now.date, startMin: 600, lengthMin: 60, label: 'Class', activityId: null, ink: false, done: false, remind: 10 })
    })
    const only = async (date: string) => (await blocksOn(date))[0]
    it('when a block starts to repeat, and by a lasting change', async () => {
      const { id, saved } = setRepeat(await only(now.date), { weeks: 1, days: [1] })
      await saved
      expect((await only('2027-03-09')).remind).toBe(10)
      const step = (await changeBlock(await only('2027-03-09'), { remind: null }, 'Changed'))!
      const all = (await makeUsual(await only('2027-03-09')))!
      expect((await only('2027-03-16')).remind ?? null).toBe(null)
      expect((await only('2027-03-02')).remind).toBe(10)
      await undo(all)
      await undo(step)
      expect((await only('2027-03-16')).remind).toBe(10)
      expect(id).toBe((await only(now.date)).id)
    })
    it('when it moves to another day', async () => {
      const b = await only(now.date)
      await moveBlock(b, { date: '2027-03-04', startMin: 900, lengthMin: 60 }, b.id, now.date)
      expect((await only('2027-03-04')).remind).toBe(10)
    })
  })
})

describe('goals', () => {
  const goal = { ...base, id: 'g', startDate: '2027-01-01', closedOn: '2027-03-02' } as Campaign
  const mine = [act('p', { campaignId: 'g' }), act('other')]
  it('count what is finished and what is still ahead, not what was missed', () => {
    expect(progress(goal, mine, [
      block('a', { activityId: 'p', done: true }), block('missed', { activityId: 'p', date: '2027-03-01' }),
      block('earlier', { activityId: 'p' }), block('running', { activityId: 'p', startMin: 690 }),
      block('friday', { activityId: 'p', date: '2027-03-05', lengthMin: 30 }), block('x', { activityId: 'other', done: true }), block('plain', { done: true }),
    ], now)).toEqual({ done: 60, planned: 90 })
  })
  it('are recorded with what they took', () => {
    expect(record(goal, new Map([['2027-01-04', 90], ['2027-01-11', 60]]))).toBe('2h 30m across 61 days')
    expect(record({ ...goal, startDate: '2027-03-02' }, new Map())).toBe('1 day')
  })
})

describe('review', () => {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  it('counts tasks finished by block or by tick, once each, with their time', () => {
    const list = [
      act('Gym', { kind: 'routine' }), act('Form', { doneAt: at('2027-03-03T10:00Z') }),
      act('Report', { doneAt: at('2027-03-04T10:00Z') }), act('Old', { doneAt: at('2027-02-20T10:00Z') }), act('Open'),
    ]
    expect(finishedTasks(list, [
      block('Gym', { activityId: 'Gym', done: true }), block('Gym', { activityId: 'Gym', done: true, date: '2027-03-04' }),
      block('Gym', { activityId: 'Gym', date: '2027-03-05' }), block('Form', { activityId: 'Form', done: true, date: '2027-03-03', lengthMin: 15 }),
      block('Lunch', { done: true }),
    ], '2027-03-01', '2027-03-07', day)).toEqual([
      { label: 'Gym', times: 2, minutes: 120 }, { label: 'Form', times: 1, minutes: 15 }, { label: 'Report', times: 1, minutes: 0 },
    ])
  })
  it('lists what is left, unless it already has a block to come', () => {
    expect(stillOpen([
      act('Tax'), act('Gym', { kind: 'routine' }), act('Essay', { dueDate: '2027-03-04' }), act('Ads', { kind: 'project' }),
      act('Site', { kind: 'project', dueDate: '2027-03-06' }), act('Later', { dueDate: '2027-03-20' }), act('Placed'), act('Done', { doneAt: 1 }),
    ], [block('b', { activityId: 'Placed' })], '2027-03-07').map((a) => a.id)).toEqual(['Essay', 'Site', 'Tax'])
  })
  it('marks each habit day, a slip outweighing the rest', () => {
    const c = (date: string, time: number, state: Checkin['state']) => ({ ...base, id: `${date}${time}`, vowId: 'v', date, time, state }) as Checkin
    expect(habitDays({ id: 'v' } as Vow, [
      c('2027-03-01', 480, 'held'), c('2027-03-02', 480, 'held'), c('2027-03-02', 600, 'slipped'), c('2027-03-03', 480, 'blank'),
    ], ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04'])).toEqual(['held', 'slipped', 'blank', 'blank'])
  })
})
