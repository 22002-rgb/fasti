import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { visibleRange } from '../../shared/layout'
import { DAY_NAMES, formatDate } from '../../shared/time'
import { useBlockActions } from '../cards/BlockCard'
import { DEFAULT_HOURS, getHours } from '../data/prefs'
import { Timeline } from '../plan/Timeline'
import { useBlockDrag } from '../plan/useBlockDrag'
import { MustPlan } from '../today/MustDo'
import { Todo } from '../today/Todo'
import { useApp, useRows } from '../ui/app'
import { Swatch } from '../ui/fields'
import { Marks } from './Marks'
import { type Day, onHoliday } from './useDays'

const PX_PER_MIN = 18 / 15

/** The days across the top, which stay in view with everything that has no time. */
export function WeekHead({ days }: { days: Day[] }) {
  const { now, open } = useApp()
  // Every day keeps a line for its type, so what is below lines up.
  const typed = days.some((d) => d.type)
  return (
    <div className="week-head">
      {days.map((d, i) => (
        <div key={d.date} data-today={d.date === now.date ? '' : undefined}>
          <button type="button" className="day-name" aria-label={formatDate(d.date)} onClick={() => open({ kind: 'day', date: d.date })}>
            {DAY_NAMES[i]} <b>{Number(d.date.slice(8))}</b>
            {typed && <small title={d.type?.name}>{d.type ? <><Swatch hue={d.type.hue ?? 0} />{d.type.name}</> : '\u00a0'}</small>}
          </button>
          <Marks day={d} most={3} />
        </div>
      ))}
    </div>
  )
}

export function Week({ days }: { days: Day[] }) {
  const { now, open, add, card, draft } = useApp()
  const { drop, toggleDone } = useBlockActions()
  const hours = useLiveQuery(getHours)
  const activities = useRows('activities') ?? []
  const columns = useMemo(() => days.map(({ date, blocks }) => ({ date, blocks })), [days])
  const blocks = columns.flatMap((c) => c.blocks)
  const today = days.some((d) => d.date === now.date)
  const shown = draft && days.some((d) => d.date === draft.date) ? draft : null
  const range = visibleRange(hours ?? DEFAULT_HOURS, shown ? [...blocks, shown] : blocks, today ? now.minute : null)

  const timeline = useRef<HTMLDivElement>(null)
  const ready = days.length > 0 && hours !== undefined
  useLayoutEffect(() => {
    if (!ready) return
    const top = timeline.current!.getBoundingClientRect().top + window.scrollY
    window.scrollTo(0, today ? Math.max(0, top + (now.minute - range.from) * PX_PER_MIN - window.innerHeight / 2) : 0)
    // Only when a different week appears, not as the clock moves.
  }, [ready, days[0]?.date])

  const dragging = useBlockDrag({ timeline, columns, range, pxPerMin: PX_PER_MIN, onDrop: (s, to, mode, moved) => drop(s, to, mode, moved, blocks, activities) })
  const ghost = dragging.drag?.ghost
  if (!ready) return <main className="week" />
  return (
    <>
      <main className="week">
        <div className="week-days" style={{ '--n': days.length } as React.CSSProperties}>
          <div className="shades" aria-hidden="true">{days.map((d) => <i key={d.date} data-holiday={onHoliday(d) ? '' : undefined} />)}</div>
          <Timeline
            timeline={timeline}
            dragging={dragging}
            columns={columns}
            range={range}
            pxPerMin={PX_PER_MIN}
            now={now}
            selectedId={card?.kind === 'block' ? card.id : null}
            draft={shown}
            onOpen={(b) => open({ kind: 'block', id: b.id, date: b.date })}
            onPick={(date, slot, gap) => add({ date, slot, gap })}
            onToggleDone={(b) => void toggleDone(b)}
          />
        </div>
        <aside>
          <MustPlan dates={days.map((d) => d.date)} blocks={blocks} dragging={dragging} />
          <section aria-label="Tasks">
            <h2>Tasks</h2>
            <Todo blocks={blocks.filter((b) => b.date >= now.date)} date={now.date} dates={days.map((d) => d.date).filter((d) => d >= now.date)} minute={now.minute} dragging={dragging} />
          </section>
        </aside>
      </main>
      {ghost && <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
    </>
  )
}
