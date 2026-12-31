import type { Activity, Vow } from '../../shared/records'
import { dayTick } from '../../shared/daily'
import { setActivityDone, settle, tickPart } from './blocks'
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
    const today = await blocksOn(date)
    const mine = today.filter((b) => b.activityId === a.id)
    const within = today.find((b) => b.parts?.some((p) => p.id === a.id && p.done !== keep))
    if (within) await tickPart(tx, within, a.id, keep)
    if (keep) {
      const block = mine.find((b) => !b.done)
      if (block) return settle(tx, block, { done: true })
      return within ?? tx.put('checkins', dayTick(a.id, date), { vowId: a.id, date, time: 0, state: 'held' })
    }
    for (const b of mine) if (b.done) await settle(tx, b, { done: false })
    await clear(tx, a.id, date)
  })
}
