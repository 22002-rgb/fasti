import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { weeklyMinutes } from '../../shared/campaigns'
import { addDays, DAY_NAMES, formatLength, mondayOf, shortDate } from '../../shared/time'
import { blocksBetween } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'

/** The Sunday review: what was done, what was held, and where the hours went. */
export function Review() {
  const { now, goDay } = useApp()
  const [week, setWeek] = useState(mondayOf(now.date))
  const end = addDays(week, 6)
  const blocks = useLiveQuery(() => blocksBetween(week, end), [week]) ?? []
  const activities = useRows('activities') ?? []
  const vows = (useRows('vows') ?? []).filter((v) => v.active)
  const checkins = useRows('checkins') ?? []
  const campaigns = (useRows('campaigns') ?? []).filter((c) => c.status === 'active')
  const must = new Set((useTabs() ?? []).filter((t) => t.must).map((t) => t.id))
  const isMust = new Set(activities.filter((a) => must.has(a.tabId)).map((a) => a.id))
  const done = blocks.filter((b) => b.done && b.activityId && isMust.has(b.activityId))
  const next = addDays(week, 7)
  return (
    <>
      <Bar title={`${shortDate(week)} to ${shortDate(end)}`}>
        <nav aria-label="Week">
          <button type="button" className="icon-button" aria-label="Earlier week" onClick={() => setWeek(addDays(week, -7))}><Icon name="back" /></button>
          <button type="button" className="icon-button" aria-label="Later week" onClick={() => setWeek(next)}><Icon name="next" /></button>
        </nav>
      </Bar>
      <main className="page">
        <h2>Musts done</h2>
        {done.length ? <ul>{done.map((b) => <li key={b.id}>{b.label}</li>)}</ul> : <p>None recorded this week.</p>}
        <h2>Habits held</h2>
        {vows.length ? (
          <ul>
            {vows.map((v) => {
              const mine = checkins.filter((c) => c.vowId === v.id && c.date >= week && c.date <= end)
              const slipped = new Set(mine.filter((c) => c.state === 'slipped').map((c) => c.date))
              const held = new Set(mine.filter((c) => c.state === 'held' && !slipped.has(c.date)).map((c) => c.date))
              return <li key={v.id}>{v.name}: {held.size} of 7 days{slipped.size > 0 && `, ${slipped.size} slipped`}</li>
            })}
          </ul>
        ) : <p>No habits yet.</p>}
        <h2>Hours per goal</h2>
        {campaigns.length ? (
          <ul>
            {campaigns.map((c) => {
              const m = weeklyMinutes(c, activities, blocks).get(week) ?? 0
              return <li key={c.id}>{c.title}: {m ? formatLength(m) : '0h'}{c.weeklyTarget > 0 && ` of ${formatLength(c.weeklyTarget)}`}</li>
            })}
          </ul>
        ) : <p>No goals yet.</p>}
        <h2>Plan the next week</h2>
        <div className="chips">
          {DAY_NAMES.map((n, i) => (
            <button key={n} type="button" onClick={() => goDay(addDays(next, i))}>{n} {shortDate(addDays(next, i))}</button>
          ))}
        </div>
      </main>
    </>
  )
}
