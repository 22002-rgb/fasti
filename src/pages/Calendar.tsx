import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { nearestFit } from '../../shared/layout'
import { resolveDay } from '../../shared/ordo'
import type { Block, CalendarEvent, Campaign, EventKind } from '../../shared/records'
import { addDays, DAY_NAMES, formatDate, formatTime, mondayOf, shortDate } from '../../shared/time'
import { addBlock } from '../data/blocks'
import { db } from '../data/db'
import { blocksOn, change, loadPlan } from '../data/store'
import { useApp } from '../ui/app'
import { Choice, LengthChoice, Panel } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'

type View = 'year' | 'month' | 'week'
interface Day { date: string; blocks: Block[]; events: CalendarEvent[]; campaigns: Campaign[] }

const KINDS: { value: EventKind; label: string }[] = [
  { value: 'holiday', label: 'Holiday: pauses repeats' },
  { value: 'semester', label: 'Semester date' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'other', label: 'Other' },
]
const monthName = (d: string, long = true) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: long ? 'long' : 'short', timeZone: 'UTC' })
const monthStart = (d: string) => `${d.slice(0, 7)}-01`
function addMonths(d: string, n: number) {
  const [y, m] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10)
}

function span(view: View, at: string): [string, string] {
  if (view === 'week') return [mondayOf(at), addDays(mondayOf(at), 6)]
  if (view === 'month') return [mondayOf(monthStart(at)), addDays(mondayOf(addDays(addMonths(at, 1), -1)), 6)]
  return [`${at.slice(0, 4)}-01-01`, `${at.slice(0, 4)}-12-31`]
}

function useDays(from: string, to: string): Map<string, Day> {
  return (
    useLiveQuery(async () => {
      const [rows, plan, campaigns] = await Promise.all([
        db.blocks.where('date').between(from, to, true, true).toArray(), loadPlan(), db.campaigns.toArray(),
      ])
      const byDate = Map.groupBy(rows, (b) => b.date)
      const days = new Map<string, Day>()
      for (let date = from; date <= to; date = addDays(date, 1))
        days.set(date, {
          date,
          blocks: resolveDay(date, byDate.get(date) ?? [], plan).blocks,
          events: plan.events.filter((e) => e.deletedAt === null && e.startDate <= date && date <= e.endDate),
          campaigns: campaigns.filter((c) => c.deletedAt === null && c.status === 'active' && c.deadline === date),
        })
      return days
    }, [from, to]) ?? new Map()
  )
}

const about = (d: Day | undefined) =>
  [...(d?.events ?? []).map((e) => e.title), ...(d?.campaigns ?? []).map((c) => `${c.title} deadline`),
    d?.blocks.length ? `${d.blocks.length} blocks` : ''].filter(Boolean).join(', ')

function MiniMonth(p: { start: string; days: Map<string, Day>; onPick: (d: string) => void; onMonth: () => void }) {
  const { now } = useApp()
  const cells: string[] = []
  for (let d = mondayOf(p.start); d < addMonths(p.start, 1); d = addDays(d, 1)) cells.push(d)
  return (
    <section className="mini">
      <h3><button type="button" onClick={p.onMonth}>{monthName(p.start)}</button></h3>
      <div>
        {cells.map((d) => {
          if (d < p.start) return <span key={d} />
          const day = p.days.get(d)
          return (
            <button
              key={d}
              type="button"
              aria-label={[formatDate(d), about(day)].filter(Boolean).join(': ')}
              title={about(day) || undefined}
              data-today={d === now.date ? '' : undefined}
              data-holiday={day?.events.some((e) => e.kind === 'holiday') ? '' : undefined}
              data-marked={day?.campaigns.length || day?.events.some((e) => e.kind !== 'holiday') ? '' : undefined}
              data-busy={day?.blocks.length ? '' : undefined}
              onClick={() => p.onPick(d)}
            >{Number(d.slice(8))}</button>
          )
        })}
      </div>
    </section>
  )
}

function DayCell(p: { day: Day; dim: boolean; full: boolean; onPick: () => void }) {
  const { now } = useApp()
  const { day } = p
  const shown = p.full ? day.blocks : day.blocks.slice(0, 3)
  return (
    <button
      type="button"
      className="cell"
      aria-label={[formatDate(day.date), about(day)].filter(Boolean).join(': ')}
      data-dim={p.dim ? '' : undefined}
      data-today={day.date === now.date ? '' : undefined}
      data-holiday={day.events.some((e) => e.kind === 'holiday') ? '' : undefined}
      onClick={p.onPick}
    >
      <b>{Number(day.date.slice(8))}</b>
      {day.events.map((e) => <span key={e.id} className="event">{e.title}</span>)}
      {day.campaigns.map((c) => <span key={c.id} className="event">◆ {c.title}</span>)}
      {shown.map((b) => (
        <span key={b.id} data-ink={b.ink ? '' : undefined}>{p.full && `${formatTime(b.startMin)} `}{b.label}</span>
      ))}
      {day.blocks.length > shown.length && <small>+{day.blocks.length - shown.length}</small>}
    </button>
  )
}

function DatePanel(p: { day: Day; onClose: () => void }) {
  const { run, goDay } = useApp()
  const { day } = p
  const [label, setLabel] = useState('')
  const [startMin, setStart] = useState(9 * 60)
  const [lengthMin, setLength] = useState(60)
  const [event, setEvent] = useState({ title: '', endDate: day.date, kind: 'holiday' as EventKind })
  const starts = Array.from({ length: 95 }, (_, i) => 300 + i * 15)
  const pencil = async () => {
    const start = nearestFit(await blocksOn(day.date), startMin, lengthMin)
    if (start === null) throw new Error('No gap that long on this day.')
    return addBlock({ date: day.date, startMin: start, lengthMin, label: label.trim(), activityId: null, ink: false, done: false })
  }
  return (
    <Panel title={formatDate(day.date)} onClose={p.onClose}>
      <button type="button" className="primary" onClick={() => goDay(day.date)}>Open this day</button>
      <ul className="lines">
        {day.events.map((e) => (
          <li key={e.id}>
            <span>{e.title} <small>{e.kind}{e.endDate > e.startDate && `, ${shortDate(e.startDate)} to ${shortDate(e.endDate)}`}</small></span>
            <button type="button" className="icon-button" aria-label={`Remove ${e.title}`} onClick={() => void run(change(`Removed ${e.title}`, null, (tx) => tx.remove('events', e.id)))}><Icon name="close" /></button>
          </li>
        ))}
        {day.campaigns.map((c) => <li key={c.id}><a href="#goals">◆ {c.title} deadline</a></li>)}
        {day.blocks.map((b) => <li key={b.id}><span>{b.label} <small>{formatTime(b.startMin)}</small></span></li>)}
      </ul>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (label.trim() && (await run(pencil()))) setLabel('')
        }}
      >
        <h3>Add a block</h3>
        <label>Label<input required maxLength={120} autoComplete="off" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <div className="pair">
          <Choice label="Around" value={startMin} options={starts.map((m) => ({ value: m, label: formatTime(m) }))} onChange={setStart} />
          <LengthChoice value={lengthMin} onChange={setLength} />
        </div>
        <button type="submit">Add block</button>
      </form>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const title = event.title.trim()
          const endDate = event.endDate < day.date ? day.date : event.endDate
          if (title && (await run(change(`Added ${title}`, null, (tx) => tx.add('events', { ...event, title, endDate, startDate: day.date })))))
            setEvent({ ...event, title: '' })
        }}
      >
        <h3>Mark on the calendar</h3>
        <label>Title<input required maxLength={120} autoComplete="off" value={event.title} onChange={(e) => setEvent({ ...event, title: e.target.value })} /></label>
        <div className="pair">
          <Choice label="Kind" value={event.kind} options={KINDS} onChange={(kind) => setEvent({ ...event, kind })} />
          <label>Until<input type="date" min={day.date} value={event.endDate} onChange={(e) => setEvent({ ...event, endDate: e.target.value || day.date })} /></label>
        </div>
        <button type="submit">Mark it</button>
      </form>
    </Panel>
  )
}

export function Calendar() {
  const { now } = useApp()
  const [view, setView] = useState<View>('month')
  const [at, setAt] = useState(now.date)
  const [picked, setPicked] = useState<string | null>(null)
  const [from, to] = span(view, at)
  const days = useDays(from, to)
  const step = (n: number) =>
    setAt(view === 'week' ? addDays(at, 7 * n) : addMonths(at, view === 'month' ? n : 12 * n))
  const title =
    view === 'year' ? at.slice(0, 4)
    : view === 'month' ? `${monthName(at)} ${at.slice(0, 4)}`
    : `${shortDate(from)} to ${shortDate(to)}`
  const day = picked ? days.get(picked) : undefined

  return (
    <>
      <Bar title={title}>
        <nav aria-label="Calendar">
          <button type="button" className="icon-button" aria-label="Earlier" onClick={() => step(-1)}><Icon name="back" /></button>
          <button type="button" onClick={() => setAt(now.date)}>Today</button>
          <button type="button" className="icon-button" aria-label="Later" onClick={() => step(1)}><Icon name="next" /></button>
          <div className="switch" role="group" aria-label="View">
            {(['week', 'month', 'year'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                {v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
        </nav>
      </Bar>
      <main className="page">
        {view === 'year' ? (
          <div className="year">
            {Array.from({ length: 12 }, (_, i) => addMonths(`${at.slice(0, 4)}-01-01`, i)).map((m) => (
              <MiniMonth key={m} start={m} days={days} onPick={setPicked} onMonth={() => { setAt(m); setView('month') }} />
            ))}
          </div>
        ) : (
          <div className="month" data-week={view === 'week' ? '' : undefined}>
            {DAY_NAMES.map((n) => <b key={n}>{n}</b>)}
            {[...days.values()].map((d) => (
              <DayCell key={d.date} day={d} full={view === 'week'} dim={view === 'month' && d.date.slice(0, 7) !== at.slice(0, 7)} onPick={() => setPicked(d.date)} />
            ))}
          </div>
        )}
        <p className="line"><a href="#patterns">Repeats and day templates</a></p>
      </main>
      {day && <DatePanel key={day.date} day={day} onClose={() => setPicked(null)} />}
    </>
  )
}
