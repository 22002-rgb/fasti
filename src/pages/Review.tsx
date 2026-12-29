import { useState } from 'react'
import { progress } from '../../shared/campaigns'
import { endOf } from '../../shared/layout'
import { habitDays, mustsDone, stillOpen } from '../../shared/review'
import { addDays, DAY_NAMES, fastiNow, formatLength, mondayOf } from '../../shared/time'
import { titleOf } from '../calendar/dates'
import { onHoliday, useDays } from '../calendar/useDays'
import { usePlace } from '../cards/Cards'
import { Due, Lead } from '../today/Todo'
import { useApp, useRows, useTabs } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { Meter, weekLine } from './Goals'

const DOTS = { held: 'held', slipped: 'slipped', blank: 'not answered' }
const dayOf = (at: number) => fastiNow(new Date(at)).date

/** Look back on a week, then plan the one after it. */
export function Review() {
  const { now, open } = useApp()
  const thisWeek = mondayOf(now.date)
  const [week, setWeek] = useState(thisWeek)
  const end = addDays(week, 6)
  const days = useDays(week, addDays(week, 13))
  const activities = useRows('activities') ?? []
  const tabs = useTabs() ?? []
  const habits = (useRows('vows') ?? []).filter((v) => v.active).sort((a, b) => a.name.localeCompare(b.name))
  const checkins = useRows('checkins') ?? []
  const goals = (useRows('campaigns') ?? []).filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))

  const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const blocks = days.filter((d) => d.date <= end).flatMap((d) => d.blocks)
  const coming = days.filter((d) => d.date > end)
  const finished = blocks.filter((b) => b.done)
  const musts = mustsDone(activities, tabs, blocks, week, end, dayOf)
  const ahead = days.flatMap((d) => d.blocks).filter((b) => b.date > now.date || (b.date === now.date && endOf(b) > now.minute))
  const waiting = stillOpen(activities, tabs, ahead, end)
  // What is due goes in the next gap. The rest waits for the week being planned, less any of it already gone.
  const soon = Array.from({ length: 14 }, (_, i) => addDays(now.date, i))
  const later = coming.map((d) => d.date).filter((d) => d >= now.date)
  const placeSoon = usePlace(soon)
  const placeLater = usePlace(later.length ? later : soon)
  const planning = addDays(week, 7) >= thisWeek

  return (
    <>
      <Bar title="Review">
        <nav aria-label="Week">
          <button type="button" className="icon-button" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><Icon name="back" /></button>
          <span className="span-label" role="status">{titleOf('week', week)}</span>
          <button type="button" className="icon-button" aria-label="Next week" disabled={week >= thisWeek} onClick={() => setWeek(addDays(week, 7))}><Icon name="next" /></button>
        </nav>
      </Bar>
      <main className="page review">
        <section aria-label="Goals">
          <h2>Goals</h2>
          {goals.map((c) => {
            const w = progress(c, activities, blocks, now)
            return (
              <a key={c.id} className="review-goal" href={`#goals/${c.id}`}>
                <span>{c.title}</span><small>{weekLine(w, c.weeklyTarget)}</small>
                {c.weeklyTarget > 0 && <Meter {...w} target={c.weeklyTarget} />}
              </a>
            )
          })}
          {!goals.length && <p className="key">No goals yet. <a href="#goals">Name one</a></p>}
        </section>
        <section aria-label="Habits">
          <h2>Habits</h2>
          {habits.length > 0 && (
            <table>
              <thead><tr><td />{DAY_NAMES.map((n) => <th key={n} scope="col" aria-label={n}>{n[0]}</th>)}<td /></tr></thead>
              <tbody>
                {habits.map((v) => {
                  const marks = habitDays(v, checkins, dates)
                  return (
                    <tr key={v.id}>
                      <th scope="row">{v.name}</th>
                      {marks.map((m, i) => <td key={i}><i data-state={m} role="img" aria-label={DOTS[m]} /></td>)}
                      <td>{marks.filter((m) => m === 'held').length} of 7</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {!habits.length && <p className="key">No habits yet.</p>}
        </section>
        <section aria-label="Musts done">
          <h2>Musts done</h2>
          <ul className="done-list">
            {musts.map((m) => <li key={m.label}><Icon name="check" />{m.label}{m.times > 1 && <small>{m.times} times</small>}</li>)}
          </ul>
          {!musts.length && <p className="key">None this week.</p>}
          {finished.length > 0 && (
            <p className="key">{formatLength(finished.reduce((n, b) => n + b.lengthMin, 0))} finished in all, across {finished.length} {finished.length === 1 ? 'block' : 'blocks'}.</p>
          )}
        </section>
        <section aria-label="Still open">
          <h2>Still open</h2>
          <ul>
            {waiting.map((a) => (
              <li key={a.id} className="todo">
                <Lead activity={a} />
                <button type="button" className="todo-body" onClick={() => open({ kind: 'activity', id: a.id })}>
                  <span>{a.title}</span>{a.dueDate && <Due date={a.dueDate} today={now.date} />}
                </button>
                <button type="button" className="icon-button" aria-label={`Place ${a.title}`} title={a.dueDate ? 'Place in the next gap' : 'Place in the week ahead'} onClick={() => void (a.dueDate ? placeSoon : placeLater)(a)}><Icon name="place" /></button>
              </li>
            ))}
          </ul>
          {!waiting.length && <p className="key">Nothing left over.</p>}
        </section>
        {planning && (
          <section className="ahead" aria-label="The week ahead">
            <h2>{week === thisWeek ? 'Next week' : 'This week'} <small>{titleOf('week', addDays(week, 7))}</small></h2>
            <div>
              {coming.map((d, i) => (
                <button key={d.date} type="button" data-holiday={onHoliday(d) ? '' : undefined} onClick={() => open({ kind: 'day', date: d.date })}>
                  <b>{DAY_NAMES[i]} {Number(d.date.slice(8))}</b>
                  <small>{d.blocks.length ? `${formatLength(d.blocks.reduce((n, b) => n + b.lengthMin, 0))} planned` : 'Open'}</small>
                  <span>{[...d.events.map((e) => e.title), ...d.campaigns.map((c) => `${c.title} deadline`), ...d.due.map((a) => `${a.title} due`), ...d.blocks.map((b) => b.label)].join(', ')}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  )
}
