import type { Activity, Block, Campaign } from './records'
import { byDue } from './activities'
import { endOf } from './layout'
import { addDays, daysBetween, formatLength, mondayOf } from './time'

/** Finished minutes per week (keyed by its Monday) for one campaign. */
export function weeklyMinutes(campaign: Campaign, activities: Activity[], blocks: Block[]) {
  const mine = new Set(activities.filter((a) => a.campaignId === campaign.id).map((a) => a.id))
  const weeks = new Map<string, number>()
  for (const b of blocks) {
    if (!b.done || b.deletedAt !== null || !b.activityId || !mine.has(b.activityId)) continue
    const week = mondayOf(b.date)
    weeks.set(week, (weeks.get(week) ?? 0) + b.lengthMin)
  }
  return weeks
}

/** Minutes finished, and still ahead, among the blocks given. */
export function progress(campaign: Campaign, activities: Activity[], blocks: Block[], now: { date: string; minute: number }) {
  const mine = new Set(activities.filter((a) => a.campaignId === campaign.id).map((a) => a.id))
  let done = 0
  let planned = 0
  for (const b of blocks) {
    if (!b.activityId || !mine.has(b.activityId)) continue
    if (b.done) done += b.lengthMin
    else if (b.date > now.date || (b.date === now.date && endOf(b) > now.minute)) planned += b.lengthMin
  }
  return { done, planned }
}

/**
 * For each goal behind its weekly hours, the next of its tasks by id, with the goal's name. A goal
 * is behind once the days gone have not had their share and what is planned will not make it up.
 */
export function nextForGoals(
  campaigns: Campaign[], activities: Activity[],
  /** Everything on this week. */
  blocks: Block[], now: { date: string; minute: number }, isStarred: (a: Activity) => boolean,
): Map<string, string> {
  const out = new Map<string, string>()
  const monday = mondayOf(now.date)
  for (const c of campaigns) {
    if (c.deletedAt !== null || c.status !== 'active' || !c.weeklyTarget) continue
    const { done, planned } = progress(c, activities, blocks, now)
    const gone = daysBetween(c.startDate > monday ? c.startDate : monday, now.date)
    if (done >= (c.weeklyTarget * gone) / 7 || done + planned >= c.weeklyTarget) continue
    const mine = activities.filter((a) => a.campaignId === c.id && a.doneAt === null && a.deletedAt === null).sort(byDue)
    if (mine[0] && !mine.some(isStarred)) out.set(mine[0].id, c.title)
  }
  return out
}

/** What an achieved goal took, such as "41h across 96 days". */
export function record(campaign: Campaign, weeks: Map<string, number>) {
  const minutes = [...weeks.values()].reduce((n, m) => n + m, 0)
  const days = daysBetween(campaign.startDate, campaign.closedOn ?? campaign.startDate) + 1
  const span = `${days} ${days === 1 ? 'day' : 'days'}`
  return minutes ? `${formatLength(minutes)} across ${span}` : span
}

/** Thinning means both of the last two full weeks fell short of the target. */
export function isThinning(campaign: Campaign, weeks: Map<string, number>, today: string) {
  const thisWeek = mondayOf(today)
  if (campaign.status !== 'active' || !campaign.weeklyTarget) return false
  return [-7, -14].every((d) => {
    const week = addDays(thisWeek, d)
    return week >= campaign.startDate && (weeks.get(week) ?? 0) < campaign.weeklyTarget
  })
}
