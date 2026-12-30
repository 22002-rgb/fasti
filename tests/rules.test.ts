import 'fake-indexeddb/auto'
import * as ece from 'http_ece'
import { createECDH, randomBytes, webcrypto } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { goalText, padOf, savePad, sessionsOf, todoGroups } from '../shared/activities'
import type { Reading } from '../shared/books'
import type { Daily } from '../shared/daily'
import { isThinning, nextForGoals } from '../shared/campaigns'
import type { Activity, Block, Campaign, Checkin, Tab, Vow } from '../shared/records'
import { dailyNotices, momentOf } from '../shared/schedule'
import { heldDays } from '../shared/vows'
import { db } from '../src/data/db'
import { blocksOn, settleDay } from '../src/data/store'
import { encrypt, fromB64url, newVapidKeys, vapidHeader } from '../worker/push'

const base = { updatedAt: 1, deletedAt: null }
const vow = (id: string, times: number[], startCount = 0): Vow =>
  ({ ...base, id, name: id, times, startCount, active: true })
const mark = (vowId: string, date: string, time: number, state: Checkin['state']): Checkin =>
  ({ ...base, id: `${vowId}|${date}|${time}`, vowId, date, time, state })

describe('vow counts', () => {
  const v = vow('v', [480, 600], 40)
  it('adds to the starting count, and blank days never reset it', () => {
    expect(heldDays(v, [])).toBe(40)
    expect(heldDays(v, [
      mark('v', '2027-01-01', 480, 'held'), mark('v', '2027-01-01', 600, 'held'),
      mark('v', '2027-01-02', 480, 'blank'), mark('v', '2027-01-09', 480, 'held'),
    ])).toBe(42)
  })
  it('starts again after a confirmed slip, and a slip spoils its own day', () => {
    expect(heldDays(v, [
      mark('v', '2027-01-01', 480, 'held'), mark('v', '2027-01-02', 480, 'held'),
      mark('v', '2027-01-02', 600, 'slipped'), mark('v', '2027-01-03', 480, 'held'),
    ])).toBe(1)
  })
})

describe('reminders', () => {
  const day = (d: string, h: number) => Date.parse(`${d}T00:00:00Z`) + h * 3_600_000
  const daily = (more: Partial<Daily>): Daily => ({ vows: [], activities: [], books: [], kept: new Map(), dayOf: (at) => new Date(at).toISOString().slice(0, 10), ...more })
  const promise = (id: string) => ({ ...vow(id, []), since: '2027-01-01' })
  const send = (d: Daily, minute: number | null = 1260) => dailyNotices(d, 'UTC', day('2027-01-05', 6), day('2027-01-05', 23), minute)
  it('says once a day what is left, and nothing once that is done', () => {
    const vows = [promise('games'), promise('scrolling')]
    const [n] = send(daily({ vows }))
    expect(n).toMatchObject({ at: day('2027-01-05', 21), title: '2 left today', body: 'games, scrolling', checkin: { date: '2027-01-05', many: true } })
    const kept = new Map([['games', new Set(['2027-01-05'])]])
    expect(send(daily({ vows, kept }))[0].body).toBe('scrolling')
    expect(send(daily({ vows: [vows[0]], kept }))).toEqual([])
    expect(send(daily({ vows }), null)).toEqual([])
    expect(send(daily({}))).toEqual([])
  })
  it('can be answered in one press only when no task is left', () => {
    const essay = { ...base, id: 'e', title: 'Essay', kind: 'task', star: '2027-01-05', doneAt: null } as Activity
    const [n] = send(daily({ vows: [promise('games')], activities: [essay] }))
    expect([n.body, n.checkin]).toEqual(['Essay, games', undefined])
    const book = { id: 'b', title: 'The Leopard', shelf: 'now', length: 300, startedOn: '2027-01-01', finishBy: '2027-01-08', time: {}, read: { '2027-01-05': 10 } } as unknown as Reading
    const [r] = send(daily({ vows: [promise('games')], books: [book] }))
    expect([r.title, r.body, r.checkin]).toEqual(['2 left today', 'games, The Leopard 1h 5m', undefined])
  })
  it('follows the time zone, clock changes and late nights', () => {
    const iso = (z: string, d: string, m: number) => new Date(momentOf(z, d, m)).toISOString()
    expect(iso('Australia/Sydney', '2027-01-05', 480)).toBe('2027-01-04T21:00:00.000Z')
    expect(iso('Europe/Rome', '2027-03-27', 480)).toBe('2027-03-27T07:00:00.000Z')
    expect(iso('Europe/Rome', '2027-03-28', 480)).toBe('2027-03-28T06:00:00.000Z')
    expect(iso('UTC', '2027-01-05', 1500)).toBe('2027-01-06T01:00:00.000Z')
  })
})

describe('the tasks beside a day', () => {
  const tabs = [{ ...base, id: 'm', name: 'To-do', order: 0, kind: 'task' }, { ...base, id: 'r', name: 'Routines', order: 1, kind: 'routine' }] as Tab[]
  const act = (id: string, dueDate: string | null = null, more: Partial<Activity> = {}) =>
    ({ ...base, id, title: id, tabId: 'm', kind: 'task', dueDate, doneAt: null, ...more }) as Activity
  const block = (activityId: string, startMin: number, done = false, date = '2027-01-05') =>
    ({ ...base, id: activityId, date, activityId, startMin, lengthMin: 60, done }) as Block
  const list = (a: Activity[], b: Block[] = [], now = 600, first: string[] = []) => {
    const g = todoGroups(a, tabs, b, '2027-01-05', now, new Set(first))
    return [...g.lists.map((l) => l.rows.map((x) => x.id)), g.planned.map((x) => x.activity.id)]
  }
  const routine = { kind: 'routine', tabId: 'r' } as const
  it('puts what is due first and leaves out what is finished or far off', () => {
    expect(list([
      act('someday'), act('friday', '2027-01-08'), act('late', '2027-01-02'), act('today', '2027-01-05'),
      act('march', '2027-03-01'), act('done', null, { doneAt: 1 }), act('gym', null, routine),
    ])).toEqual([['late', 'today', 'friday', 'someday'], ['gym'], []])
  })
  it('moves a to-do to Planned once it has a time, and back if that passes', () => {
    expect(list([act('form')], [block('form', 700)])).toEqual([['form']])
    expect(list([act('form')], [block('form', 500)])).toEqual([['form'], []])
    expect(list([act('form')], [block('form', 500, false, '2027-01-07')])).toEqual([['form']])
  })
  it('puts what is starred first within its own type, whatever is due, and keeps it there with a time', () => {
    const all = [act('late', '2027-01-02'), act('star'), act('march', '2027-03-01'), act('gym', null, routine), act('piano', null, routine)]
    expect(list(all, [block('star', 700)], 600, ['star', 'march', 'piano'])).toEqual([['march', 'star', 'late'], ['piano', 'gym'], []])
  })
  it('keeps routines and projects on their lists, and routines never due', () => {
    expect(list([act('gym', '2027-01-01', routine)], [block('gym', 700)])).toEqual([['gym'], []])
    expect(list([act('ads', null, { kind: 'project' })], [block('ads', 700)])).toEqual([['ads'], []])
  })
})

it('gathers older notes, links and reminders to self onto one page', () => {
  const old = { notes: 'Bar 32', links: [{ label: 'Score', url: 'imslp.org/x' }], message: 'You like this.', leftOff: 'page 2' } as Activity
  expect(padOf(old)).toBe('Bar 32\nScore: https://imslp.org/x\nYou like this.\nLeft off: page 2')
  expect(padOf({ ...old, ...savePad(padOf(old)) })).toBe(padOf(old))
  expect(goalText({ victory: 'From memory', milestones: [{ id: '1', text: 'Hands together', done: true }] } as Campaign))
    .toBe('From memory\n✓ Hands together')
})

it('counts what a project has taken', () => {
  const b = (id: string, more = {}) => ({ ...base, id, activityId: 'p', lengthMin: 45, done: true, ...more }) as Block
  expect(sessionsOf({ id: 'p' } as Activity, [b('1'), b('2'), b('3', { done: false }), b('4', { deletedAt: 1 }), b('5', { activityId: 'q' })]))
    .toEqual({ count: 2, minutes: 90 })
})

it('puts the next task of a goal first once the goal is behind its week', () => {
  const goal = { ...base, id: 'g', title: 'Thesis', status: 'active', weeklyTarget: 420, startDate: '2027-01-04' } as Campaign
  const act = (id: string, dueDate: string | null) => ({ ...base, id, title: id, kind: 'task', dueDate, doneAt: null, campaignId: 'g' }) as Activity
  const tasks = [act('later', null), act('soon', '2027-01-20')]
  const on = (date: string, lengthMin: number, done: boolean) => ({ ...base, id: date, date, startMin: 600, lengthMin, activityId: 'soon', done }) as Block
  const next = (date: string, blocks: Block[] = [], starred = false) => [...nextForGoals([goal], tasks, blocks, { date, minute: 540 }, () => starred)]
  // Monday has nothing to make up yet. By Wednesday two hours should be done.
  expect(next('2027-01-04')).toEqual([])
  expect(next('2027-01-06')).toEqual([['soon', 'Thesis']])
  expect(next('2027-01-06', [on('2027-01-05', 120, true)])).toEqual([])
  expect(next('2027-01-06', [on('2027-01-08', 420, false)])).toEqual([])
  expect(next('2027-01-06', [], true)).toEqual([])
})

it('flags a campaign after two full weeks under target, not before', () => {
  const c = { ...base, id: 'c', status: 'active', weeklyTarget: 120, startDate: '2027-01-04' } as Campaign
  const weeks = new Map([['2027-01-04', 60], ['2027-01-11', 60]])
  expect(isThinning(c, weeks, '2027-01-14')).toBe(false)
  expect(isThinning(c, weeks, '2027-01-18')).toBe(true)
  expect(isThinning(c, new Map([['2027-01-11', 120]]), '2027-01-18')).toBe(false)
})

it('settles blocks two devices put at the same time, the same way in either order', async () => {
  const b = (id: string, updatedAt: number, startMin: number) => ({
    ...base, id, updatedAt, date: '2027-01-05', startMin, lengthMin: 60, label: id,
    activityId: null, done: false, dirty: 0 as const,
  })
  const results = []
  for (const order of [['a', 'b'], ['b', 'a']]) {
    await db.blocks.clear()
    for (const id of order) await db.blocks.put(b(id, id === 'a' ? 5 : 9, id === 'a' ? 600 : 630))
    await settleDay('2027-01-05')
    results.push((await blocksOn('2027-01-05')).map((x) => [x.id, x.startMin, x.updatedAt]))
  }
  expect(results[0]).toEqual([['a', 600, 5], ['b', 660, 10]])
  expect(results[1]).toEqual(results[0])
})

it('encrypts a push message that an independent library can read, and signs its sender', async () => {
  const device = createECDH('prime256v1')
  const auth = randomBytes(16)
  const sub = {
    endpoint: 'https://push.example/abc',
    keys: { p256dh: device.generateKeys().toString('base64url'), auth: auth.toString('base64url') },
  }
  const sealed = await encrypt(sub, 'No games, No scrolling')
  const read = ece.decrypt(Buffer.from(sealed), {
    version: 'aes128gcm', privateKey: device, authSecret: auth.toString('base64url'),
  })
  expect(read.toString()).toBe('No games, No scrolling')

  const keys = await newVapidKeys()
  const token = /t=([^,]+), k=/.exec(await vapidHeader(keys, sub.endpoint, 'https://fasti.example'))![1]
  const [head, body, sig] = token.split('.')
  const key = await webcrypto.subtle.importKey(
    'raw', fromB64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  expect(await webcrypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, key, fromB64url(sig), new TextEncoder().encode(`${head}.${body}`))).toBe(true)
  expect(JSON.parse(Buffer.from(body, 'base64url').toString()).aud).toBe('https://push.example')
})
