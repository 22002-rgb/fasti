import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { nextForGoals } from '../../shared/campaigns'
import { type Daily, keptDays, type Star, starOn, untimed, type Want } from '../../shared/daily'
import type { Activity, Block } from '../../shared/records'
import { addDays, fastiNow, mondayOf } from '../../shared/time'
import { useDays } from '../calendar/useDays'
import { useBooks } from '../data/useBooks'
import { db } from '../data/db'
import { useApp, useRows } from '../ui/app'

const dayOf = (at: number) => fastiNow(new Date(at)).date

/** Everything that decides what a day must have, or null while it loads. */
export function useDaily(): Daily | null {
  const vows = useRows('vows')
  const activities = useRows('activities')
  const books = useBooks()
  const kept = useLiveQuery(async () => {
    const [checkins, blocks] = await Promise.all([db.checkins.toArray(), db.blocks.filter((b) => b.done && !!b.activityId).toArray()])
    return keptDays(checkins, blocks)
  })
  return useMemo(() => (vows && activities && books && kept ? { vows, activities, books, kept, dayOf } : null), [vows, activities, books, kept])
}

export interface Shown extends Star {
  /** The goal that put it first today, by falling behind its weekly hours. */
  goal?: string
}
export interface Stars {
  daily: Daily
  behind: ReadonlyMap<string, string>
  /** How a task stands on a day, if anything puts it first there. */
  on: (a: Activity, date: string) => Shown | null
}
/** What is put first: by hand with a star, or by a goal that is behind. */
export function useStars(): Stars | null {
  const { now } = useApp()
  const daily = useDaily()
  const goals = useRows('campaigns')
  const monday = mondayOf(now.date)
  const week = useDays(monday, addDays(monday, 6))
  return useMemo(() => {
    if (!daily || !goals) return null
    const wanted = (a: Activity) => {
      const s = starOn(a, now.date, now.date, daily)
      return !!s && !s.met
    }
    const behind = week.length ? nextForGoals(goals, daily.activities, week.flatMap((d) => d.blocks), now, wanted) : new Map<string, string>()
    return {
      daily, behind,
      on: (a, date) => {
        const star = starOn(a, date, now.date, daily)
        if (star || date !== now.date || !behind.has(a.id)) return star
        const kept = daily.kept.get(a.id)?.has(date) ?? false
        return { kept, met: kept, late: false, goal: behind.get(a.id) }
      },
    }
  }, [daily, goals, week, now.date, now.minute])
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
/** What is starred, or to be read, and has no time yet on the days given. */
export function useWants(dates: string[], blocks: Block[]): Want[] {
  const { now } = useApp()
  const stars = useStars()
  const ahead = useAhead()
  return stars ? untimed(dates, now.date, stars.daily, withAhead(blocks, dates, ahead), stars.behind) : []
}
