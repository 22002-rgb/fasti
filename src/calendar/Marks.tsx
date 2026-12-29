import { weekday } from '../../shared/time'
import { useApp } from '../ui/app'
import type { Day } from './useDays'

/** What a day holds besides its blocks: holidays, dates, goal deadlines and things due. */
export function Marks({ day, most = 99, full }: { day: Day; most?: number; full?: boolean }) {
  const { open } = useApp()
  const openDay = () => open({ kind: 'day', date: day.date })
  const marks = [
    ...day.events.map((e) => {
      // A long holiday is one band across the week, named once.
      const named = full || e.startDate === day.date || weekday(day.date) === 0
      return (
        <button key={e.id} type="button" className="mark-event" data-kind={e.kind} data-more={e.endDate > day.date ? '' : undefined} data-from={e.startDate < day.date ? '' : undefined} title={e.title} aria-label={e.title} onClick={openDay}>
          {named ? e.title : ' '}
        </button>
      )
    }),
    ...day.campaigns.map((c) => <a key={c.id} className="mark-goal" href="#goals" title={`${c.title} deadline`}><i />{c.title}</a>),
    ...day.due.map((a) => (
      <button key={a.id} type="button" className="mark-due" title={`${a.title} is due`} onClick={() => open({ kind: 'activity', id: a.id })}><i />{a.title}</button>
    )),
  ]
  return (
    <div className="marks">
      {day.clashes.length > 0 && <button type="button" className="mark-clash" onClick={openDay}>No room for {day.clashes.map((c) => c.label).join(', ')}</button>}
      {marks.length > most ? [...marks.slice(0, most - 1), <button key="more" type="button" onClick={openDay}>+{marks.length - most + 1} more</button>] : marks}
    </div>
  )
}
