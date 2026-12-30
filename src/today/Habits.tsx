import type { PointerEvent } from 'react'
import { BOOK, readingOn } from '../../shared/books'
import { type Daily, runOf } from '../../shared/daily'
import type { Block } from '../../shared/records'
import { formatLength, formatTime, SNAP } from '../../shared/time'
import { Tick } from '../cards/ActivityCard'
import { setHabit } from '../data/daily'
import { setRead } from '../data/books'
import type { useBlockDrag } from '../plan/useBlockDrag'
import { useApp } from '../ui/app'
import { useDaily } from './useDaily'

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
/** The habits a day asks for, and what there is to read. */
export function habitsOn(daily: Daily, date: string) {
  const vows = daily.vows.filter((v) => v.active && (v.since ?? '') <= date).sort(byName).map((vow) => ({ vow, kept: daily.kept.get(vow.id)?.has(date) ?? false }))
  const reading = readingOn(daily.books, date).map((r) => ({ ...r, kept: r.read >= r.share }))
  return { vows, reading, left: [...vows, ...reading].filter((x) => !x.kept).length, total: vows.length + reading.length }
}

/** What is kept every day, at one tick each. Today's reading works itself out, and can be dragged onto the day. */
export function Habits({ date, blocks = [], dragging }: { date: string; blocks?: Block[]; dragging?: ReturnType<typeof useBlockDrag> }) {
  const { now, run, phone } = useApp()
  const daily = useDaily()
  if (!daily) return null
  const { vows, reading, left, total } = habitsOn(daily, date)
  const tick = (title: string, kept: boolean, onToggle: () => Promise<unknown>) =>
    date > now.date ? <span className="lead" /> : <Tick label={title} done={kept} onToggle={() => void onToggle()} />
  return (
    <section className="habits" aria-label="Habits">
      <h2>Habits {total > 0 && <small role="status">{left ? `${total - left} of ${total}` : 'All kept'}</small>}</h2>
      {total === 0 && <p className="key">{phone ? 'None yet. Add them on the computer.' : <>None yet. Add them in <a href="#tasks/daily">Tasks</a>.</>}</p>}
      <ul>
        {vows.map(({ vow, kept }) => {
          const row = runOf(vow, now.date, daily)
          return (
            <li key={vow.id} className="todo" data-kept={kept ? '' : undefined}>
              {tick(vow.name, kept, () => run(setHabit(vow, date, !kept)))}
              <div className="todo-body"><span>{vow.name}</span>{row > 0 && <small title="Kept in a row">{row} {row === 1 ? 'day' : 'days'}</small>}</div>
            </li>
          )
        })}
        {reading.map((r) => {
          const block = blocks.find((b) => b.activityId === r.id && !b.done)
          const todo = r.share - r.read
          const says = <><span>{r.title}</span><small>{[!r.kept && block && formatTime(block.startMin), formatLength(r.kept ? r.read : todo)].filter(Boolean).join(', ')}</small></>
          return (
            <li key={r.id} className="todo" data-kept={r.kept ? '' : undefined}>
              {tick(r.title, r.kept, () => run(setRead(r.id, r.title, date, !r.kept)))}
              {phone ? <div className="todo-body">{says}</div> : (
                <button
                  type="button" className="todo-body"
                  onPointerDown={(e: PointerEvent<HTMLElement>) => dragging?.begin(e, { id: r.id, label: r.title, startMin: null, lengthMin: Math.max(SNAP, Math.ceil(todo / SNAP) * SNAP) }, 'move')}
                  onClick={() => { if (!dragging?.suppressClick.current) location.hash = `reading/${r.id.slice(BOOK.length)}` }}
                  onContextMenu={(e) => e.preventDefault()}
                >{says}</button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
