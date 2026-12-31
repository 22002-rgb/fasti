import type { Activity, Block, Checkin, Vow } from './records'
import { addDays, mondayOf, weekday } from './time'

/** One thing a day must have: a habit, or a starred task. */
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
  for (const b of blocks) {
    if (!b.activityId || b.deletedAt !== null) continue
    if (b.done) add(b.activityId, b.date)
    for (const p of b.parts ?? []) if (p.done) add(p.id, b.date)
  }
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
