import { newActivity } from '../../shared/activities'
import type { Activity, Block, Part, Tab } from '../../shared/records'
import { db } from './db'
import { tickPart } from './blocks'
import { blocksOn, change, type Tx } from './store'

/** A task to put inside another: one there already, or a name for a new one. */
export type Joining = { id: string; title: string } | { id?: undefined; title: string }

/** New tasks inside a project are done once. Anywhere else they are of the same type as what holds them. */
const listFor = async (group: Tab): Promise<Tab> =>
  group.kind === 'project'
    ? (await db.tabs.filter((t) => t.deletedAt === null && t.kind === 'task').toArray()).sort((a, b) => a.order - b.order)[0] ?? group
    : group
export async function join(tx: Tx, joining: Joining[], tab: Tab): Promise<string[]> {
  const list = await listFor(tab)
  const ids: string[] = []
  for (const j of joining) ids.push(j.id ?? await tx.add('activities', newActivity(j.title, list)))
  return ids
}

/** Starts from the task as saved, so quick changes in a row all count. */
const edit = (group: Activity, message: string, work: (parts: string[], tx: Tx) => Promise<string[]> | string[]) =>
  change(message, null, async (tx) => {
    const now = await db.activities.get(group.id)
    if (now) await tx.patch('activities', group.id, { parts: await work(now.parts ?? [], tx) })
  })
export const putInside = (group: Activity, joining: Joining, tab: Tab) =>
  edit(group, `Put ${joining.title} in ${group.title}`, async (parts, tx) => [...new Set([...parts, ...(await join(tx, [joining], tab))])])
export const takeOut = (group: Activity, m: Activity) =>
  edit(group, `Took ${m.title} out of ${group.title}`, (parts) => parts.filter((id) => id !== m.id))
/** Puts one task before another. */
export const moveBefore = (group: Activity, m: Activity, other: Activity) =>
  edit(group, `Moved ${m.title}`, (parts) => parts.flatMap((id) => (id === m.id ? [] : id === other.id ? [m.id, id] : [id])))

/** Ticks one task inside a block. The last one finishes the block. */
export const setPart = (b: Block, p: Part, done: boolean) =>
  change(`${done ? 'Finished' : 'Reopened'} ${p.label}`, b.date, async (tx) => {
    const now = (await blocksOn(b.date)).find((x) => x.id === b.id)
    if (now) await tickPart(tx, now, p.id, done)
  })
