import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { dueOf } from '../../shared/activities'
import { progress } from '../../shared/campaigns'
import { endOf } from '../../shared/layout'
import { finishedTasks, habitDays, stillOpen } from '../../shared/review'
import { addDays, DAY_NAMES, fastiNow, formatDate, formatLength, mondayOf } from '../../shared/time'
import { titleOf } from '../calendar/dates'
import { onHoliday, useDays } from '../calendar/useDays'
import { Due, Lead } from '../cards/ActivityCard'
import { dayNotes } from '../data/prefs'
import { useApp, useRows } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { Meter, weekLine } from './Goals'

const DOTS = { held: 'held', slipped: 'slipped', blank: 'not answered' }
const dayOf = (at: number) => fastiNow(new Date(at)).date
const lengthOf = (blocks: { lengthMin: number }[]) => blocks.reduce((n, b) => n + b.lengthMin, 0)
const plural = (n: number, one: string) => (n === 1 ? one : `${one}s`)

/** A week looked back on, day by day, then the one after it to plan. */
export function Review() {
  const { now, open } = useApp()
  const thisWeek = mondayOf(now.date)
  const [week, setWeek] = useState(thisWeek)
  const end = addDays(week, 6)
  const all = useDays(week, addDays(week, 13))
  const notes = useLiveQuery(() => dayNotes(week, end), [week])
  const activities = useRows('activities') ?? []
  const habits = (useRows('vows') ?? []).filter((v) => v.active).sort((a, b) => a.name.localeCompare(b.name))
  const checkins = useRows('checkins') ?? []
  const goals = (useRows('campaigns') ?? []).filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))

  const days = all.filter((d) => d.date <= end).map((d) => {
    const done = d.blocks.filter((b) => b.done)
    return { ...d, minutes: lengthOf(done), count: done.length, won: notes?.get(d.date)?.won ?? '' }
  })
  const coming = all.filter((d) => d.date > end)
  const blocks = days.flatMap((d) => d.blocks)
  const most = Math.max(60, ...days.map((d) => d.minutes))
  const total = days.reduce((n, d) => n + d.minutes, 0)
  const done = finishedTasks(activities, blocks, week, end, dayOf)
  const marks = habits.map((v) => ({ habit: v, days: habitDays(v, checkins, days.map((d) => d.date)) }))
  const answered = marks.flatMap((m) => m.days).filter((d) => d !== 'blank')
  const held = answered.filter((d) => d === 'held').length
  const ahead = all.flatMap((d) => d.blocks).filter((b) => b.date > now.date || (b.date === now.date && endOf(b) > now.minute))
  const waiting = stillOpen(activities, ahead, end)
  const figures: [string, string][] = [
    [total ? formatLength(total) : '0h', 'finished'],
    [String(done.length), `${plural(done.length, 'task')} done`],
    ...(answered.length ? [[`${held} of ${answered.length}`, 'habit days held'] as [string, string]] : []),
    [String(waiting.length), 'still open'],
  ]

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
        <dl className="figures" aria-label="The week in figures">
          {figures.map(([n, what]) => <div key={what}><dt>{what}</dt><dd>{n}</dd></div>)}
        </dl>
        <section className="days" aria-label="Day by day">
          {days.map((d, i) => (
            <a
              key={d.date} href={d.date <= now.date ? `#close/${d.date}` : `#today/${d.date}`} data-today={d.date === now.date ? '' : undefined}
              aria-label={`${formatDate(d.date)}: ${d.minutes ? `${formatLength(d.minutes)} finished` : 'nothing finished'}${d.won && `. ${d.won}`}`}
            >
              <span className="tower"><i style={{ height: `${(d.minutes / most) * 100}%` }} /></span>
              <b>{DAY_NAMES[i]} {Number(d.date.slice(8))}</b>
              <small>{d.minutes ? formatLength(d.minutes) : d.date > now.date ? '' : 'None'}</small>
              {d.won && <p>{d.won}</p>}
            </a>
          ))}
        </section>
        <section className="box" aria-label="Goals">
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
          {!goals.length && <p className="key">No goals yet. <a href="#goals/edit">Set one</a></p>}
        </section>
        <section className="box" aria-label="Habits">
          <h2>Habits</h2>
          {habits.length > 0 && (
            <table>
              <thead><tr><td />{DAY_NAMES.map((n) => <th key={n} scope="col" aria-label={n}>{n[0]}</th>)}<td /></tr></thead>
              <tbody>
                {marks.map(({ habit, days: d }) => (
                  <tr key={habit.id}>
                    <th scope="row">{habit.name}</th>
                    {d.map((m, i) => <td key={i}><i data-state={m} role="img" aria-label={DOTS[m]} /></td>)}
                    <td>{d.filter((m) => m === 'held').length} of 7</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!habits.length && <p className="key">No habits yet.</p>}
        </section>
        <section className="box" aria-label="Done">
          <h2>Done</h2>
          <ul className="done-list">
            {done.map((m) => <li key={m.label}><Icon name="check" /><span>{m.label}</span><small>{[m.times > 1 && `${m.times} times`, m.minutes && formatLength(m.minutes)].filter(Boolean).join(', ')}</small></li>)}
          </ul>
          {!done.length && <p className="key">No tasks finished this week.</p>}
        </section>
        <section className="box" aria-label="Still open">
          <h2>Still open</h2>
          <ul>
            {waiting.map((a) => (
              <li key={a.id} className="todo">
                <Lead activity={a} />
                <button type="button" className="todo-body" onClick={() => open({ kind: 'activity', id: a.id })}>
                  <span>{a.title}</span>{dueOf(a) && <Due date={dueOf(a)!} today={now.date} />}
                </button>
              </li>
            ))}
          </ul>
          {!waiting.length && <p className="key">Nothing left over.</p>}
        </section>
        {addDays(week, 7) >= thisWeek && (
          <section className="ahead" aria-label="The week ahead">
            <h2>
              {week === thisWeek ? 'Next week' : 'This week'} <small>{titleOf('week', addDays(week, 7))}</small>
              <a className="primary" href={`#calendar/week/${addDays(week, 7)}`}>Plan the week</a>
            </h2>
            <div>
              {coming.map((d, i) => (
                <button key={d.date} type="button" data-holiday={onHoliday(d) ? '' : undefined} onClick={() => open({ kind: 'day', date: d.date })}>
                  <b>{DAY_NAMES[i]} {Number(d.date.slice(8))}</b>
                  <small>{d.blocks.length ? `${formatLength(lengthOf(d.blocks))} planned` : 'Open'}</small>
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
