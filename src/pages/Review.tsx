import { useState } from 'react'
import { dueOf } from '../../shared/activities'
import { progress } from '../../shared/campaigns'
import { isWon, scoreOn, starOn, timesOf } from '../../shared/daily'
import { endOf } from '../../shared/layout'
import { finishedTasks, stillOpen } from '../../shared/review'
import { addDays, DAY_NAMES, fastiNow, formatDate, formatLength, mondayOf } from '../../shared/time'
import { titleOf } from '../calendar/dates'
import { useDays } from '../calendar/useDays'
import { Due, Lead } from '../cards/ActivityCard'
import { readBetween } from '../../shared/books'
import { useDaily } from '../today/useDaily'
import { useApp, useRows } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { Meter, weekLine } from './Goals'
import { Mosaic } from './Mosaic'

const MARKS = { kept: 'kept', missed: 'missed', open: 'not yet', free: 'not needed', none: 'not asked' }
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
  const daily = useDaily()
  const activities = useRows('activities') ?? []
  const goals = (useRows('campaigns') ?? []).filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))

  const days = all.filter((d) => d.date <= end).map((d) => {
    const done = d.blocks.filter((b) => b.done)
    return { ...d, minutes: lengthOf(done), count: done.length, score: daily && d.date <= now.date ? scoreOn(d.date, now.date, daily) : null }
  })
  const coming = all.filter((d) => d.date > end)
  const blocks = days.flatMap((d) => d.blocks)
  const most = Math.max(60, ...days.map((d) => d.minutes))
  const total = days.reduce((n, d) => n + d.minutes, 0)
  const done = finishedTasks(activities, blocks, week, end, dayOf)
  const won = days.filter((d) => d.score && isWon(d.score)).length
  const asked = days.filter((d) => d.score && d.score.total > 0).length
  // Each habit and starred routine, with the days it was kept that week and how many it was for.
  const each = (daily ? [
    ...daily.vows.filter((v) => v.active).map((v) => ({ id: v.id, title: v.name, times: 7, asked: (d: string) => (v.since ?? '') <= d })),
    ...daily.activities.filter((a) => a.kind === 'routine').map((a) => ({ id: a.id, title: a.title, times: timesOf(a), asked: (d: string) => !!starOn(a, d, now.date, daily) })),
  ] : []).flatMap(({ asked, ...m }) => {
    const marks = days.map(({ date: d }): keyof typeof MARKS =>
      d > now.date || !asked(d) ? 'none' : daily!.kept.get(m.id)?.has(d) ? 'kept' : m.times < 7 ? 'free' : d === now.date ? 'open' : 'missed')
    return marks.some((k) => k !== 'none') ? [{ ...m, marks }] : []
  }).sort((a, b) => a.title.localeCompare(b.title))
  const read = daily ? readBetween(daily.books, week, end) : 0
  const ahead = all.flatMap((d) => d.blocks).filter((b) => b.date > now.date || (b.date === now.date && endOf(b) > now.minute))
  const waiting = stillOpen(activities, ahead, end)
  const figures: [string, string][] = [
    [total ? formatLength(total) : '0h', 'finished'],
    [String(done.length), `${plural(done.length, 'task')} done`],
    ...(asked ? [[`${won} of ${asked}`, 'days won'] as [string, string]] : []),
    ...(read ? [[formatLength(read), 'read'] as [string, string]] : []),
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
              key={d.date} href={`#today/${d.date}`} data-won={d.score && isWon(d.score) ? '' : undefined} data-today={d.date === now.date ? '' : undefined}
              aria-label={`${formatDate(d.date)}: ${d.minutes ? `${formatLength(d.minutes)} finished` : 'nothing finished'}${d.score && isWon(d.score) ? '. Day won' : ''}`}
            >
              <span className="tower"><i style={{ height: `${(d.minutes / most) * 100}%` }} /></span>
              <b>{DAY_NAMES[i]} {Number(d.date.slice(8))}</b>
              <small>{d.minutes ? formatLength(d.minutes) : d.date > now.date ? '' : 'None'}</small>
            </a>
          ))}
        </section>
        {daily && <Mosaic daily={daily} year={end.slice(0, 4)} />}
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
          {each.length > 0 && (
            <table>
              <thead><tr><td />{DAY_NAMES.map((n) => <th key={n} scope="col" aria-label={n}>{n[0]}</th>)}<td /></tr></thead>
              <tbody>
                {each.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.title}</th>
                    {m.marks.map((k, i) => <td key={i}><i data-state={k} role="img" aria-label={MARKS[k]} /></td>)}
                    <td>{m.marks.filter((k) => k === 'kept').length} of {m.times < 7 ? m.times : m.marks.filter((k) => k !== 'none').length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!each.length && <p className="key">None yet. <a href="#tasks/daily">Add one</a></p>}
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
                <button key={d.date} type="button" onClick={() => open({ kind: 'day', date: d.date })}>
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
