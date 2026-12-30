import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { type Daily, keptDays } from '../../shared/daily'
import { fastiNow } from '../../shared/time'
import { db } from '../data/db'
import { useRows } from '../ui/app'

const dayOf = (at: number) => fastiNow(new Date(at)).date

/** Everything that decides what a day must have, or null while it loads. */
export function useDaily(): Daily | null {
  const vows = useRows('vows')
  const activities = useRows('activities')
  const kept = useLiveQuery(async () => {
    const [checkins, blocks] = await Promise.all([db.checkins.toArray(), db.blocks.filter((b) => b.done && !!b.activityId).toArray()])
    return keptDays(checkins, blocks)
  })
  return useMemo(() => (vows && activities && kept ? { vows, activities, kept, dayOf } : null), [vows, activities, kept])
}
