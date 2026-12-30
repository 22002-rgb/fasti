import type { Activity, Vow } from '../../shared/records'
import type { Want } from '../../shared/daily'
import { dayTick } from '../../shared/daily'
import { gaps, nearestFit, type Range } from '../../shared/layout'
import { SNAP } from '../../shared/time'
import { patchBlock, setActivityDone } from './blocks'
import { db } from './db'
import { blocksOn, change } from './store'

/** Ticks a habit for a day. */
export const setHabit = (v: Vow, date: string, keep: boolean) =>
  change(`${keep ? 'Kept' : 'Cleared'} ${v.name}`, date, async (tx) => {
    if (keep) return tx.put('checkins', dayTick(v.id, date), { vowId: v.id, date, time: 0, state: 'held' })
    await clear(tx, v.id, date)
  })
const clear = async (tx: Parameters<Parameters<typeof change>[2]>[0], id: string, date: string) => {
  for (const c of await db.checkins.where('date').equals(date).filter((x) => x.vowId === id && x.deletedAt === null).toArray())
    await tx.patch('checkins', c.id, { state: 'blank' })
}

/** Ticks a starred task for a day. If it has a block then, that is finished with it, so its hours count. */
export function setKept(a: Activity, date: string, keep: boolean) {
  if (a.kind === 'task') return setActivityDone(a, keep, date)
  return change(`${keep ? 'Finished' : 'Cleared'} ${a.title}`, date, async (tx) => {
    const mine = (await blocksOn(date)).filter((b) => b.activityId === a.id)
    if (keep) {
      const block = mine.find((b) => !b.done)
      if (block) return patchBlock(tx, block, { done: true })
      return tx.put('checkins', dayTick(a.id, date), { vowId: a.id, date, time: 0, state: 'held' })
    }
    for (const b of mine) if (b.done) await patchBlock(tx, b, { done: false })
    await clear(tx, a.id, date)
  })
}

/**
 * Gives everything a time at once. Each goes where it was last time and for as long, or to the
 * nearest open time. Without a last time it takes the first gap.
 */
export async function placeAll(wants: Want[], now: { date: string; minute: number }, hours: Range) {
  const saved = await db.blocks.filter((b) => b.deletedAt === null && !!b.activityId).toArray()
  const lastOf = (id: string) => saved.filter((b) => b.activityId === id).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)[0]
  const known = wants.map((w) => ({ ...w, last: lastOf(w.id) })).sort((a, b) => a.date.localeCompare(b.date) || Number(!a.last) - Number(!b.last))
  const placed: { want: Want; startMin: number; lengthMin: number }[] = []
  const missed: Want[] = []
  for (const date of new Set(known.map((w) => w.date))) {
    const taken = (await blocksOn(date)).map(({ startMin, lengthMin }) => ({ startMin, lengthMin }))
    const from = date === now.date ? Math.max(hours.from, Math.ceil(now.minute / SNAP) * SNAP) : hours.from
    const range = { from, to: hours.to }
    for (const { last, ...want } of known.filter((w) => w.date === date)) {
      const longest = Math.max(0, ...gaps(taken, range).map((g) => g.to - g.from))
      const lengthMin = Math.min(longest, want.lengthMin ?? last?.lengthMin ?? SNAP)
      const startMin = lengthMin >= SNAP ? nearestFit(taken, Math.max(from, last?.startMin ?? from), lengthMin, range) : null
      if (startMin === null) missed.push(want)
      else {
        placed.push({ want, startMin, lengthMin })
        taken.push({ startMin, lengthMin })
      }
    }
  }
  if (!placed.length) throw new Error('No open time is left for them.')
  const what = placed.length === 1 ? placed[0].want.title : `${placed.length} things`
  return change(`Placed ${what}${missed.length ? `. No room for ${missed.map((w) => w.title).join(', ')}` : ''}`, now.date, async (tx) => {
    for (const { want, startMin, lengthMin } of placed)
      await tx.add('blocks', { date: want.date, startMin, lengthMin, label: want.title, activityId: want.id, done: false })
  })
}

