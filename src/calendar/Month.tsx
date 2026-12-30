import { DAY_NAMES, formatTime, mondayOf, addDays } from '../../shared/time'
import { useApp } from '../ui/app'
import { Swatch } from '../ui/fields'
import { addMonths, monthName } from './dates'
import { type Day, named, onHoliday } from './useDays'

const flag = (on: unknown) => (on ? '' : undefined)

function Cell({ day, dim }: { day: Day; dim: boolean }) {
  const { now, open } = useApp()
  // Dates and deadlines come before ordinary blocks, as there is room for only a few.
  const lines: { id: string; kind: string; text: string; at?: string }[] = [
    ...day.events.map((e) => ({ id: e.id, kind: 'event', text: e.title })),
    ...day.campaigns.map((c) => ({ id: c.id, kind: 'goal', text: c.title })),
    ...day.due.map((a) => ({ id: a.id, kind: 'due', text: a.title })),
    ...day.blocks.map((b) => ({ id: b.id, kind: b.done ? 'done' : 'block', text: b.label, at: formatTime(b.startMin) })),
  ]
  const most = lines.length > 4 ? 3 : 4
  return (
    <button
      type="button" className="cell" aria-label={named(day)} title={named(day)} onClick={() => open({ kind: 'day', date: day.date })}
      data-dim={flag(dim)} data-today={flag(day.date === now.date)} data-holiday={flag(onHoliday(day))}
    >
      <b>{Number(day.date.slice(8))}{day.type && <small><Swatch hue={day.type.hue ?? 0} />{day.type.name}</small>}</b>
      {lines.slice(0, most).map((l) => (
        <span key={l.id} data-kind={l.kind}>{l.at && <small>{l.at}</small>}{l.text}</span>
      ))}
      {lines.length > most && <small>+{lines.length - most} more</small>}
    </button>
  )
}

export const Month = ({ days, month }: { days: Day[]; month: string }) => (
  <main className="page">
    <div className="month">
      {DAY_NAMES.map((n) => <b key={n}>{n}</b>)}
      {days.map((d) => <Cell key={d.date} day={d} dim={d.date.slice(0, 7) !== month.slice(0, 7)} />)}
    </div>
  </main>
)

export function Year({ days, onMonth }: { days: Day[]; onMonth: (month: string) => void }) {
  const { now, open } = useApp()
  if (!days.length) return <main className="page" />
  const byDate = new Map(days.map((d) => [d.date, d]))
  return (
    <main className="page">
      <div className="year">
        {Array.from({ length: 12 }, (_, i) => addMonths(days[0].date, i)).map((m) => {
          const cells: string[] = []
          for (let d = mondayOf(m); d < addMonths(m, 1); d = addDays(d, 1)) cells.push(d)
          return (
            <section key={m} className="mini">
              <h3><button type="button" onClick={() => onMonth(m)}>{monthName(m)}</button></h3>
              <div>
                {cells.map((d) => {
                  const day = byDate.get(d)
                  if (d < m || !day) return <span key={d} />
                  return (
                    <button
                      key={d} type="button" aria-label={named(day)} title={named(day)} onClick={() => open({ kind: 'day', date: d })}
                      data-today={flag(d === now.date)} data-holiday={flag(onHoliday(day))} data-busy={flag(day.blocks.length)}
                      data-marked={flag(day.campaigns.length || day.due.length || day.events.some((e) => e.kind !== 'holiday'))}
                    >{Number(d.slice(8))}</button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
