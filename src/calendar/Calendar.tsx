import { useEffect, useState } from 'react'
import { addDays } from '../../shared/time'
import { useApp } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { addMonths, span, titleOf, type View } from './dates'
import { Month, Year } from './Month'
import { useDays } from './useDays'
import { Week, WeekHead } from './Week'

const VIEWS: [View, string][] = [['week', 'Week'], ['month', 'Month'], ['year', 'Year']]

/** The view is in the address, so back and reload keep it. "#calendar/week/2027-03-08" opens a week. */
export function Calendar({ view: address }: { view: string }) {
  const [chosen, day] = address.split('/')
  const { now } = useApp()
  const view = VIEWS.find(([v]) => v === chosen)?.[0] ?? 'week'
  const [at, setAt] = useState(day ?? now.date)
  useEffect(() => {
    if (day) setAt(day)
  }, [day])
  const days = useDays(...span(view, at))
  // While another span loads, the last one is still in hand.
  const fresh = days[0]?.date === span(view, at)[0] && days.at(-1)?.date === span(view, at)[1] ? days : []
  const step = (n: number) => setAt(view === 'week' ? addDays(at, 7 * n) : addMonths(at, view === 'month' ? n : 12 * n))
  const [from, to] = span(view, at)

  return (
    <>
      <Bar
        title={titleOf(view, at)}
        below={view === 'week' && <WeekHead days={fresh} />}
      >
        <nav aria-label="Calendar">
          <button type="button" className="icon-button" aria-label={`Previous ${view}`} onClick={() => step(-1)}><Icon name="back" /></button>
          <button type="button" disabled={from <= now.date && now.date <= to} onClick={() => setAt(now.date)}>Today</button>
          <button type="button" className="icon-button" aria-label={`Next ${view}`} onClick={() => step(1)}><Icon name="next" /></button>
          <div className="switch" role="group" aria-label="View">
            {VIEWS.map(([v, name]) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => { location.hash = `calendar/${v}` }}>{name}</button>
            ))}
          </div>
        </nav>
      </Bar>
      {view === 'year' ? <Year days={fresh} onMonth={(m) => { setAt(m); location.hash = 'calendar/month' }} />
        : view === 'month' ? <Month days={fresh} month={at} />
        : <Week days={fresh} />}
    </>
  )
}
