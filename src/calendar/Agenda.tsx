import { useLayoutEffect } from 'react'
import { endOf } from '../../shared/layout'
import { DAY_NAMES, dayLabel, formatLength, formatTime, shortDate, weekday } from '../../shared/time'
import { Tick } from '../cards/ActivityCard'
import { useBlockActions } from '../cards/BlockCard'
import { useApp } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Marks } from './Marks'
import { about, type Day, named, onHoliday } from './useDays'

/** Brings a day to just under the bar, which is measured now as it grows while loading. */
const show = (date: string, smooth?: boolean) => {
  const y = document.getElementById(`day-${date}`)!.getBoundingClientRect().top + window.scrollY
  window.scrollTo({ top: y - document.querySelector('.bar')!.clientHeight, behavior: smooth ? 'smooth' : 'instant' })
}

/** The phone's week: seven days within thumb's reach, each a press away. */
export function AgendaHead({ days }: { days: Day[] }) {
  const { now } = useApp()
  return (
    <div className="strip" role="group" aria-label="Days">
      {days.map((d, i) => (
        <button
          key={d.date} type="button" aria-label={named(d)} onClick={() => show(d.date, true)}
          data-today={d.date === now.date ? '' : undefined} data-holiday={onHoliday(d) ? '' : undefined} data-busy={about(d) ? '' : undefined}
        >
          <small>{DAY_NAMES[i][0]}</small>{Number(d.date.slice(8))}
        </button>
      ))}
    </div>
  )
}

export function Agenda({ days }: { days: Day[] }) {
  const { now, open, add } = useApp()
  const { toggleDone } = useBlockActions()
  const first = days[0]?.date
  useLayoutEffect(() => {
    if (!first) return
    if (days.some((d) => d.date === now.date) && weekday(now.date) > 0) show(now.date)
    else window.scrollTo(0, 0)
    // Only when a different week appears.
  }, [first])
  return (
    <main className="page agenda">
      {days.map((d) => {
        const near = dayLabel(d.date, now.date)
        return (
          <section key={d.date} id={`day-${d.date}`} aria-label={near} data-past={d.date < now.date ? '' : undefined}>
            <h2>
              <button type="button" onClick={() => open({ kind: 'day', date: d.date })}>
                {near}{/^[TY]o|^Ye/.test(near) && <small>{DAY_NAMES[weekday(d.date)]} {shortDate(d.date)}</small>}
              </button>
              <button type="button" className="icon-button" aria-label={`Add to ${near}`} onClick={() => add({ due: d.date })}><Icon name="add" /></button>
            </h2>
            <Marks day={d} full />
            <ul>
              {d.blocks.map((b) => (
                <li key={b.id} data-done={b.done ? '' : undefined} data-ink={b.ink ? '' : undefined}>
                  <button type="button" className="agenda-block" aria-label={`${b.label}, ${formatTime(b.startMin)} to ${formatTime(endOf(b))}${typeof b.remind === 'number' ? ', reminder on' : ''}. Edit`} onClick={() => open({ kind: 'block', id: b.id, date: d.date })}>
                    <time>{formatTime(b.startMin)}</time><i /><span>{b.label}</span><small>{typeof b.remind === 'number' && <Icon name="bell" />}{formatLength(b.lengthMin)}</small>
                  </button>
                  <Tick label={b.label} done={b.done} onToggle={() => void toggleDone(b)} />
                </li>
              ))}
            </ul>
            {!d.blocks.length && <p className="key">Nothing planned</p>}
          </section>
        )
      })}
    </main>
  )
}
