import { bestRun, type Daily, isWon, scoreOn } from '../../shared/daily'
import { addDays, formatDate, weekday } from '../../shared/time'
import { useApp } from '../ui/app'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** A tile for each day of a year, laid week by week. A day won is gold, and one partly kept is paler. */
export function Mosaic({ daily, year }: { daily: Daily; year: string }) {
  const { now, goDay } = useApp()
  const first = `${year}-01-01`
  const all: string[] = []
  for (let d = first; d.startsWith(year); d = addDays(d, 1)) all.push(d)
  const scores = new Map(all.filter((d) => d <= now.date).map((d) => [d, scoreOn(d, now.date, daily)]))
  const past = [...scores.values()]
  const won = past.filter(isWon).length
  const best = bestRun(past)
  const says = (d: string) => {
    const s = scores.get(d)
    return `${formatDate(d)}${!s || !s.total ? '' : isWon(s) ? ': won' : `: ${s.done} of ${s.total}`}`
  }
  const column = (d: string) => Math.floor((all.indexOf(d) + weekday(first)) / 7) + 1
  return (
    <section className="box mosaic" aria-label={`Days won in ${year}`}>
      <h2>{year} <small>{won ? `${days(won)} won${best > 1 ? `, ${best} in a row at best` : ''}` : 'No days won yet'}</small></h2>
      <div className="mosaic-scroll">
        <div className="mosaic-months" aria-hidden="true">
          {MONTHS.map((m, i) => <span key={m} style={{ gridColumn: column(`${year}-${String(i + 1).padStart(2, '0')}-01`) }}>{m}</span>)}
        </div>
        {/* The weeks above say the same for the keyboard, one day at a time. */}
        <div className="tiles" role="img" aria-label={`${days(won)} won in ${year}`}>
          {all.map((d, i) => {
            const s = scores.get(d)
            const share = s?.total ? s.done / s.total : 0
            return (
              <button
                key={d} type="button" tabIndex={-1} title={says(d)} style={i ? undefined : { gridRow: weekday(d) + 1 }}
                data-share={isWon(s ?? { date: d, done: 0, total: 0 }) ? 'won' : share >= 0.5 ? 'most' : share > 0 ? 'some' : undefined}
                data-ahead={s ? undefined : ''} data-today={d === now.date ? '' : undefined} onClick={() => goDay(d)}
              />
            )
          })}
        </div>
      </div>
      <p className="key"><i />None <i data-share="some" />Some <i data-share="most" />Most <i data-share="won" />All habits and starred tasks: day won</p>
    </section>
  )
}
