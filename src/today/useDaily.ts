import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { type Daily, keptDays, type Star, starOn } from '../../shared/daily'
import type { Activity, Block } from '../../shared/records'
import { fastiNow } from '../../shared/time'
import { db } from '../data/db'
import { useApp, useRows } from '../ui/app'

const dayOf = (at: number) => fastiNow(new Date(at)).date

/** Everything that decides what a day must have, or null while it loads. */
export function useDaily(): Daily | null {
  const vows = useRows('vows')
  const activities = useRows('activities')
  const kept = useLiveQuery(async () => {
    const [checkins, blocks] = await Promise.all([db.checkins.toArray(), db.blocks.filter((b) => !!b.activityId && (b.done || !!b.parts?.some((p) => p.done))).toArray()])
    return keptDays(checkins, blocks)
  })
  return useMemo(() => (vows && activities && kept ? { vows, activities, kept, dayOf } : null), [vows, activities, kept])
}

export interface Stars {
  daily: Daily
  /** How a task stands on a day, if it is starred for it. */
  on: (a: Activity, date: string) => Star | null
}
export function useStars(): Stars | null {
  const { now } = useApp()
  const daily = useDaily()
  return useMemo(() => daily && { daily, on: (a, date) => starOn(a, date, now.date, daily) }, [daily, now.date])
}

/** Every block saved from today on, wherever it is. */
export function useAhead(): Block[] {
  const { now } = useApp()
  return useLiveQuery(() => db.blocks.where('date').aboveOrEqual(now.date).filter((b) => b.deletedAt === null && !!b.activityId).toArray(), [now.date]) ?? []
}
export const withAhead = (shown: Block[], dates: string[], ahead: Block[]) => {
  const here = new Set(shown.map((b) => b.id))
  return [...shown, ...ahead.filter((b) => !dates.includes(b.date) && !here.has(b.id))]
}
