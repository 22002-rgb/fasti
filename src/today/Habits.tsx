import { type Daily, runOf } from '../../shared/daily'
import { Tick } from '../cards/ActivityCard'
import { setHabit } from '../data/daily'
import { useApp } from '../ui/app'
import { useDaily } from './useDaily'

/** The habits a day asks for. */
export function habitsOn(daily: Daily, date: string) {
  const habits = daily.vows.filter((v) => v.active && (v.since ?? '') <= date)
    .sort((a, b) => a.name.localeCompare(b.name)).map((vow) => ({ vow, kept: daily.kept.get(vow.id)?.has(date) ?? false }))
  return { habits, left: habits.filter((h) => !h.kept).length, total: habits.length }
}

/** What is kept every day, at one tick each. */
export function Habits({ date }: { date: string }) {
  const { now, run, phone } = useApp()
  const daily = useDaily()
  if (!daily) return null
  const { habits, left, total } = habitsOn(daily, date)
  return (
    <section className="habits" aria-label="Habits">
      <h2>Habits {total > 0 && <small role="status">{left ? `${total - left} of ${total}` : 'All kept'}</small>}</h2>
      {total === 0 && <p className="key">{phone ? 'None yet. Add them on the computer.' : <>None yet. Add them in <a href="#tasks/daily">Tasks</a>.</>}</p>}
      <ul>
        {habits.map(({ vow, kept }) => {
          const row = runOf(vow, now.date, daily)
          return (
            <li key={vow.id} className="todo" data-kept={kept ? '' : undefined}>
              {date > now.date ? <span className="lead" /> : <Tick label={vow.name} done={kept} onToggle={() => void run(setHabit(vow, date, !kept))} />}
              <div className="todo-body"><span>{vow.name}</span>{row > 0 && <small title="Kept in a row">{row} {row === 1 ? 'day' : 'days'}</small>}</div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
