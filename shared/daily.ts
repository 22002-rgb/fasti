import type { Activity, Block, Checkin, Vow } from './records'
import { addDays } from './time'

/** One thing a day must have: something kept every day, or a starred task. */
export interface Must {
  id: string
  title: string
  vow?: Vow
  activity?: Activity
  /** Starred for an earlier day and still not done. */
  late: boolean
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
  for (const b of blocks) if (b.done && b.activityId && b.deletedAt === null) add(b.activityId, b.date)
  return kept
}

/** The day a starred task stopped being a must, by being done. */
function doneOn(a: Activity, { kept, dayOf }: Daily): string | null {
  if (a.doneAt !== null) return dayOf(a.doneAt)
  if (a.kind !== 'project' || !a.star) return null
  return [...(kept.get(a.id) ?? [])].filter((d) => d >= a.star!).sort()[0] ?? null
}

/** A star on a routine is for every day. On anything else it is for one day, and holds until it is done. */
export function isStarred(a: Activity, daily: Daily, today: string): boolean {
  if (!a.star || a.doneAt !== null) return false
  const done = doneOn(a, daily)
  return done === null || done >= today
}

export function mustsOn(date: string, today: string, daily: Daily): Must[] {
  const starred = daily.activities.flatMap((a): Must[] => {
    if (a.deletedAt !== null || !a.star) return []
    const done = doneOn(a, daily)
    if (done !== null && done < date) return []
    // A day to come has only what was starred for it.
    const on = a.kind === 'routine' || date <= today ? a.star <= date : a.star === date
    return on ? [{ id: a.id, title: a.title, activity: a, late: a.kind !== 'routine' && a.star < date && done !== date }] : []
  })
  const vows = daily.vows
    .filter((v) => v.deletedAt === null && v.active && (v.since ?? '') <= date)
    .map((v): Must => ({ id: v.id, title: v.name, vow: v, late: false }))
  const byTitle = (a: Must, b: Must) => a.title.localeCompare(b.title)
  return [...starred.sort(byTitle), ...vows.sort(byTitle)]
}

export const isKept = (m: Must, date: string, { kept, dayOf }: Daily) =>
  m.activity?.kind === 'task'
    ? m.activity.doneAt !== null && dayOf(m.activity.doneAt) <= date
    : kept.get(m.id)?.has(date) ?? false

/** Days kept in a row. Today counts once ticked, and does not break the row before that. */
export function runOf(m: Must, today: string, { kept }: Daily): number {
  const days = kept.get(m.id) ?? new Set()
  let n = days.has(today) ? 1 : 0
  for (let d = addDays(today, -1); ; d = addDays(d, -1)) {
    // Unbroken back to when it moved here, so the days before that count too.
    if (m.vow?.since && d < m.vow.since) return n + m.vow.startCount
    if (!days.has(d)) return n
    n++
  }
}

export interface Score { date: string; done: number; total: number }
export const isWon = (s: Score) => s.total > 0 && s.done === s.total
export function scoreOn(date: string, today: string, daily: Daily): Score {
  const musts = mustsOn(date, today, daily)
  return { date, done: musts.filter((m) => isKept(m, date, daily)).length, total: musts.length }
}
/** Days won in a row, up to today. */
export function wonRun(today: string, daily: Daily): number {
  let n = isWon(scoreOn(today, today, daily)) ? 1 : 0
  for (let d = addDays(today, -1); isWon(scoreOn(d, today, daily)); d = addDays(d, -1)) n++
  return n
}
