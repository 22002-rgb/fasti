import { byDue } from './activities'
import { BOOK, type Reading, readingOn } from './books'
import type { Activity, Block, Checkin, Vow } from './records'
import { addDays, mondayOf, weekday } from './time'

/** One thing a day must have to be won: a habit, or a starred task. */
export interface Must {
  id: string
  title: string
  vow?: Vow
  activity?: Activity
}
/** The days each thing was kept, by its id. */
export type Kept = Map<string, Set<string>>
export interface Daily {
  vows: Vow[]
  activities: Activity[]
  kept: Kept
  books: Reading[]
  /** The Fasti day of a moment. */
  dayOf: (at: number) => string
}

/** Every tick is one record a day. Older ones had a time, and a slip that outweighed the rest. */
export const dayTick = (id: string, date: string) => `${id}|${date}|0`

/** A tick keeps a day, and so does finishing a block of the task. */
export function keptDays(checkins: Checkin[], blocks: Block[]): Kept {
  const kept: Kept = new Map()
  const add = (id: string, date: string) => {
    if (!kept.has(id)) kept.set(id, new Set())
    kept.get(id)!.add(date)
  }
  const slipped = new Set<string>()
  for (const c of checkins) {
    if (c.deletedAt !== null) continue
    if (c.state === 'held') add(c.vowId, c.date)
    if (c.state === 'slipped') slipped.add(`${c.vowId}|${c.date}`)
  }
  for (const s of slipped) {
    const [id, date] = s.split('|')
    kept.get(id)?.delete(date)
  }
  for (const b of blocks) if (b.done && b.activityId && b.deletedAt === null) add(b.activityId, b.date)
  return kept
}

const DAYS = 7
/** How many days a week a starred routine is for. */
export const timesOf = (a: Activity) => Math.min(DAYS, Math.max(1, a.starTimes ?? DAYS))

/** The day a starred task stopped being one, by being done. */
function doneOn(a: Activity, { kept, dayOf }: Daily): string | null {
  if (a.doneAt !== null) return dayOf(a.doneAt)
  if (a.kind !== 'project' || !a.star) return null
  return [...(kept.get(a.id) ?? [])].filter((d) => d >= a.star!).sort()[0] ?? null
}

/** A star on a routine stays. On anything else it is for one day, and holds until it is done. */
export function isStarred(a: Activity, daily: Daily, today: string): boolean {
  if (!a.star || a.doneAt !== null) return false
  const done = doneOn(a, daily)
  return done === null || done >= today
}

/** How a starred task stands on a day. */
export interface Star {
  /** Done on that day. */
  kept: boolean
  /** Nothing more is wanted of it that day. */
  met: boolean
  /** Starred for an earlier day and still not done. */
  late: boolean
  /** For so many times a week: how many days that week have it, up to and including this one. */
  week?: { done: number; of: number }
}
const isKept = (id: string, a: Activity | undefined, date: string, { kept, dayOf }: Daily) =>
  a?.kind === 'task' ? a.doneAt !== null && dayOf(a.doneAt) <= date : kept.get(id)?.has(date) ?? false
const countBetween = (days: Set<string> | undefined, from: string, to: string) => [...(days ?? [])].filter((d) => from <= d && d <= to).length

export function starOn(a: Activity, date: string, today: string, daily: Daily): Star | null {
  if (a.deletedAt !== null || !a.star) return null
  const done = doneOn(a, daily)
  if (done !== null && done < date) return null
  // A day to come has only what was starred for it.
  if (!(a.kind === 'routine' || date <= today ? a.star <= date : a.star === date)) return null
  const kept = isKept(a.id, a, date, daily)
  if (a.kind !== 'routine') return { kept, met: kept, late: a.star < date && !kept }
  const of = timesOf(a)
  if (of === DAYS) return { kept, met: kept, late: false }
  const week = { done: countBetween(daily.kept.get(a.id), mondayOf(date), date), of }
  return { kept, met: kept || week.done >= of, late: false, week }
}

/** Something wanted three times a week becomes a must only once every day left is needed for it. */
function isForced(date: string, s: Star): boolean {
  if (!s.week) return true
  const left = s.week.of - (s.week.done - (s.kept ? 1 : 0))
  return left > 0 && left >= DAYS - weekday(date)
}

export function mustsOn(date: string, today: string, daily: Daily): Must[] {
  const starred = daily.activities.flatMap((a): Must[] => {
    const s = starOn(a, date, today, daily)
    return s && isForced(date, s) ? [{ id: a.id, title: a.title, activity: a }] : []
  })
  const vows = daily.vows
    .filter((v) => v.deletedAt === null && v.active && (v.since ?? '') <= date)
    .map((v): Must => ({ id: v.id, title: v.name, vow: v }))
  const byTitle = (a: Must, b: Must) => a.title.localeCompare(b.title)
  return [...starred.sort(byTitle), ...vows.sort(byTitle)]
}
export const mustKept = (m: Must, date: string, daily: Daily) => isKept(m.id, m.activity, date, daily)

/** Days a habit was kept in a row. Today counts once ticked, and does not break the row before that. */
export function runOf(vow: Vow, today: string, { kept }: Daily): number {
  const days = kept.get(vow.id) ?? new Set()
  let n = days.has(today) ? 1 : 0
  for (let d = addDays(today, -1); ; d = addDays(d, -1)) {
    // Unbroken back to when it moved here, so the days before that count too.
    if (vow.since && d < vow.since) return n + vow.startCount
    if (!days.has(d)) return n
    n++
  }
}

export interface Score { date: string; done: number; total: number }
export const isWon = (s: Score) => s.total > 0 && s.done === s.total
export function scoreOn(date: string, today: string, daily: Daily): Score {
  const musts = mustsOn(date, today, daily)
  return { date, done: musts.filter((m) => mustKept(m, date, daily)).length, total: musts.length }
}
/** The longest row of days won among those given, in order. */
export const bestRun = (scores: Score[]) =>
  scores.reduce(({ now, best }, s) => (isWon(s) ? { now: now + 1, best: Math.max(best, now + 1) } : { now: 0, best }), { now: 0, best: 0 }).best

/** Something that should have a time on a day and does not. */
export interface Want {
  date: string
  id: string
  title: string
  /** How long it must be, where that is known. */
  lengthMin?: number
}
/**
 * Everything starred, and today's reading, that still has no block on the days given. What is
 * wanted a few times a week is spread over it rather than asked for every day until it is met.
 */
export function untimed(
  dates: string[], today: string, daily: Daily, blocks: Block[],
  /** Tasks put first for a goal that is behind. They are for today. */
  behind: ReadonlyMap<string, string> = new Map(),
): Want[] {
  const planned = new Map<string, Set<string>>()
  for (const b of blocks) if (b.activityId && b.deletedAt === null) planned.set(b.activityId, (planned.get(b.activityId) ?? new Set()).add(b.date))
  const out: Want[] = []
  const want = (w: Want) => {
    planned.set(w.id, (planned.get(w.id) ?? new Set()).add(w.date))
    out.push(w)
  }
  const tasks = daily.activities.filter((a) => a.star || behind.has(a.id)).sort((a, b) => Number(!a.star) - Number(!b.star) || byDue(a, b))
  for (const date of dates.filter((d) => d >= today)) {
    for (const a of tasks) {
      if (a.doneAt !== null || a.deletedAt !== null) continue
      const star = starOn(a, date, today, daily)
      if (!star && !(date === today && behind.has(a.id))) continue
      const has = planned.get(a.id) ?? new Set<string>()
      if (star?.met || isKept(a.id, a, date, daily) || has.has(date)) continue
      if (a.kind !== 'routine' && dates.some((d) => has.has(d))) continue
      if (star?.week) {
        const monday = mondayOf(date)
        const all = new Set([...(daily.kept.get(a.id) ?? []), ...has])
        if (countBetween(all, monday, addDays(monday, DAYS - 1)) >= star.week.of) continue
        if (countBetween(all, monday, addDays(date, -1)) >= Math.ceil((star.week.of * (weekday(date) + 1)) / DAYS)) continue
      }
      want({ date, id: a.id, title: a.title })
    }
    for (const b of daily.books) {
      // The days ahead take the same share as today.
      const due = readingOn([b], today)[0]
      const left = due && (date === today ? due.share - due.read : due.share)
      if (!due || left <= 0 || (date > today && date > b.finishBy!) || planned.get(BOOK + b.id)?.has(date)) continue
      want({ date, id: BOOK + b.id, title: b.title, lengthMin: Math.ceil(left / 15) * 15 })
    }
  }
  return out
}
