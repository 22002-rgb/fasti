import type { Activity, Block, Campaign } from './records'
import { addDays, mondayOf } from './time'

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

/** Thinning means both of the last two full weeks fell short of the target. */
export function isThinning(campaign: Campaign, weeks: Map<string, number>, today: string) {
  const thisWeek = mondayOf(today)
  if (campaign.status !== 'active' || !campaign.weeklyTarget) return false
  return [-7, -14].every((d) => {
    const week = addDays(thisWeek, d)
    return week >= campaign.startDate && (weeks.get(week) ?? 0) < campaign.weeklyTarget
  })
}
