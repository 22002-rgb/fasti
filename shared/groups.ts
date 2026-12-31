import type { Activity, Block, Part } from './records'
import { SNAP } from './time'

/** Tasks by id, as needed to see what is inside one. */
export type ById = ReadonlyMap<string, Activity>
export const byId = (activities: Activity[]): ById => new Map(activities.map((a) => [a.id, a]))

/** The tasks inside another that are still there, in order. */
export const membersOf = (a: Activity, all: ById): Activity[] =>
  (a.parts ?? []).flatMap((id) => { const m = all.get(id); return m && m.deletedAt === null ? [m] : [] })
/** Everything inside a task that is still open. It shows there, and not again on its own list. */
export const insideAny = (activities: Activity[]): Set<string> =>
  new Set(activities.filter((a) => a.deletedAt === null && a.doneAt === null).flatMap((a) => a.parts ?? []))

/** What a new block of a task holds. A project does not unfold, as one session rarely covers it all. */
export const partsFor = (a: Activity, all: ById): Part[] =>
  a.kind === 'project' ? [] : membersOf(a, all).filter((m) => m.doneAt === null).map((m) => ({ id: m.id, label: m.title, min: SNAP, done: false }))
/** Everything lands at the shortest length, and a group at that for each task inside. */
export const landsAt = (a: Activity, all: ById) => Math.max(1, partsFor(a, all).length) * SNAP

const STEP = 5
const LEAST = 10
/** Shares out a length in the proportions the parts have now, so they always fill it exactly. */
export function fit(parts: Part[], total: number): Part[] {
  const sum = parts.reduce((n, p) => n + p.min, 0)
  if (sum === total || !parts.length) return parts
  // Too short for each to be read. They share it evenly until it is longer.
  if (total < parts.length * LEAST) return parts.map((p) => ({ ...p, min: total / parts.length }))
  const ideal = parts.map((p) => (p.min * total) / sum)
  const mins = ideal.map((m) => Math.max(LEAST, Math.floor(m / STEP) * STEP))
  for (let left = total - mins.reduce((a, b) => a + b, 0); left !== 0; left -= Math.sign(left) * STEP) {
    // Whichever is furthest from its share gives or takes the next five minutes.
    const off = mins.map((m, i) => (left > 0 ? ideal[i] - m : m > LEAST ? m - ideal[i] : -Infinity))
    mins[off.indexOf(Math.max(...off))] += Math.sign(left) * STEP
  }
  return parts.map((p, i) => ({ ...p, min: mins[i] }))
}

/** A block with what is inside it now. Until it is done, it follows changes made to its group. */
export function withParts(b: Block, all: ById): Block {
  const group = b.activityId ? all.get(b.activityId) : undefined
  const saved = b.parts ?? []
  if (b.done || !group || group.deletedAt !== null) return saved.length ? { ...b, parts: fit(saved, b.lengthMin) } : b
  const members = group.kind === 'project' ? [] : membersOf(group, all)
  const kept = saved.flatMap((p) => {
    const m = members.find((x) => x.id === p.id)
    return m ? [{ ...p, label: m.title, done: p.done || (m.kind === 'task' && m.doneAt !== null) }] : []
  })
  const each = kept.length ? kept.reduce((n, p) => n + p.min, 0) / kept.length : SNAP
  const fresh = members.filter((m) => m.doneAt === null && !kept.some((p) => p.id === m.id)).map((m) => ({ id: m.id, label: m.title, min: each, done: false }))
  const parts = [...kept, ...fresh]
  if (!parts.length) return b.parts ? { ...b, parts: undefined } : b
  return { ...b, parts: fit(parts, b.lengthMin) }
}

/** Puts one part where another is. The time in all stays as it was. */
export function reorder(parts: Part[], from: number, to: number): Part[] {
  const next = [...parts]
  next.splice(Math.min(parts.length - 1, Math.max(0, to)), 0, ...next.splice(from, 1))
  return next
}
/** Moves the line after a part, giving time to one side from the other. */
export function shift(parts: Part[], at: number, by: number): Part[] {
  const [a, b] = [parts[at], parts[at + 1]]
  const least = Math.min(LEAST, a.min, b.min)
  const move = Math.min(b.min - least, Math.max(least - a.min, Math.round(by / STEP) * STEP))
  return parts.map((p, i) => (i === at ? { ...p, min: a.min + move } : i === at + 1 ? { ...p, min: b.min - move } : p))
}

/** The minutes of a block that are finished, which may be only some of what is inside it. */
export const doneIn = (b: Block) => (b.done ? b.lengthMin : fit(b.parts ?? [], b.lengthMin).filter((p) => p.done).reduce((n, p) => n + p.min, 0))

export const holds = (b: Block, id: string) => b.activityId === id || !!b.parts?.some((p) => p.id === id)
/** The minutes a block gives to some tasks: all of it if it is theirs, or else their parts of it. */
export function minutesFor(b: Block, mine: ReadonlySet<string>): { done: number; left: number } {
  if (b.activityId && mine.has(b.activityId)) return b.done ? { done: b.lengthMin, left: 0 } : { done: 0, left: b.lengthMin }
  const parts = fit(b.parts ?? [], b.lengthMin).filter((p) => mine.has(p.id))
  const sum = (done: boolean) => parts.filter((p) => p.done === done).reduce((n, p) => n + p.min, 0)
  return { done: sum(true), left: sum(false) }
}
