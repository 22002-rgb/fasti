import { dayTick, type Must } from '../../shared/daily'
import { db } from './db'
import { patchBlock, setActivityDone } from './blocks'
import { blocksOn, change } from './store'

/** Ticks something for a day. If it has a block then, that is finished with it, so its hours count. */
export function setKept(m: Must, date: string, keep: boolean) {
  if (m.activity?.kind === 'task') return setActivityDone(m.activity, keep, date)
  return change(`${keep ? 'Kept' : 'Cleared'} ${m.title}`, date, async (tx) => {
    const mine = m.activity ? (await blocksOn(date)).filter((b) => b.activityId === m.id) : []
    if (keep) {
      const block = mine.find((b) => !b.done)
      if (block) return patchBlock(tx, block, { done: true })
      return tx.put('checkins', dayTick(m.id, date), { vowId: m.id, date, time: 0, state: 'held' })
    }
    for (const b of mine) if (b.done) await patchBlock(tx, b, { done: false })
    for (const c of await db.checkins.where('date').equals(date).filter((x) => x.vowId === m.id && x.deletedAt === null).toArray())
      await tx.patch('checkins', c.id, { state: 'blank' })
  })
}
