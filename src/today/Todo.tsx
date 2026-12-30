import { useLiveQuery } from 'dexie-react-hooks'
import { type PointerEvent, useState } from 'react'
import type { Want } from '../../shared/daily'
import { dueOf, starredFirst, todoGroups } from '../../shared/activities'
import type { Activity, Block } from '../../shared/records'
import { DAY_NAMES, dayLabel, formatTime, SNAP, weekday } from '../../shared/time'
import { Due, Lead, Tick } from '../cards/ActivityCard'
import { placeAll, setKept } from '../data/daily'
import { DEFAULT_HOURS, getHours } from '../data/prefs'
import type { useBlockDrag } from '../plan/useBlockDrag'
import { useApp, useRows, useTabs } from '../ui/app'
import { Icon } from '../ui/Icon'
import { habitsOn, Habits } from './Habits'
import { type Shown, type Stars, useAhead, useStars, useWants, withAhead } from './useDaily'

type Dragging = ReturnType<typeof useBlockDrag>
/** The first of the days given on which something is still wanted, and how it stands there. */
function standing(stars: Stars, a: Activity, dates: string[]): Shown | null {
  const all = dates.map((d) => stars.on(a, d)).filter((s) => s !== null)
  return all.find((s) => !s.met) ?? all[0] ?? null
}

/** What to say beside a task: how it stands, then when it is planned or due. */
function Beside({ activity: a, block, star, untimed }: { activity: Activity; block?: Block; star: Shown | null; untimed: number }) {
  const { now, date } = useApp()
  const due = dueOf(a)
  const steps = a.checklist.length > 0 && `${a.checklist.filter((s) => s.done).length}/${a.checklist.length}`
  return (
    <>
      {star?.goal && <small title={`${star.goal} is behind its weekly hours`}>for {star.goal}</small>}
      {star?.late && <small data-late="">since {dayLabel(a.star!, now.date)}</small>}
      {star?.week && <small title="Days this week">{star.week.done} of {star.week.of}</small>}
      {steps && <small>{steps}</small>}
      {untimed > 0 ? <small>{untimed === 1 ? 'No time' : `${untimed} days to place`}</small>
        : block ? <small>{block.date !== date && `${DAY_NAMES[weekday(block.date)]} `}{formatTime(block.startMin)}</small>
        : due && <Due date={due} today={now.date} />}
      {star && <i className="star-mark" data-met={star.met ? '' : undefined} title="Starred"><Icon name="star" /></i>}
    </>
  )
}

/** Drag it onto the day, tick it, or press it to see its notes. Changing it happens in Tasks. */
function Row(p: { activity: Activity; block?: Block; planned?: boolean; star: Shown | null; untimed?: number; dragging?: Dragging }) {
  const { open, run, date, now } = useApp()
  const { activity: a, block, star } = p
  // A starred routine or project can be ticked for the day without ever having had a time.
  const daily = star && !star.goal && a.kind !== 'task' && date <= now.date
  return (
    <li className="todo" data-quiet={p.planned || block?.done || star?.kept ? '' : undefined}>
      {daily ? <Tick label={a.title} done={star.kept} onToggle={() => void run(setKept(a, date, !star.kept))} /> : <Lead activity={a} doneToday={block?.done} />}
      <button
        type="button"
        className="todo-body"
        onPointerDown={(e: PointerEvent<HTMLElement>) =>
          p.dragging?.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: SNAP }, 'move')}
        onClick={() => !p.dragging?.suppressClick.current && open({ kind: 'activity', id: a.id })}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span>{a.title}</span>
        <Beside activity={a} block={block} star={star} untimed={p.untimed ?? 0} />
      </button>
    </li>
  )
}

/** On how many of the days in view each still needs a time. */
const countWants = (wants: Want[]) => new Map([...Map.groupBy(wants, (w) => w.id)].map(([id, ws]) => [id, ws.length]))

/** One press gives everything starred, and today's reading, a time. */
export function PlaceAll({ dates, blocks }: { dates: string[]; blocks: Block[] }) {
  const { now, run } = useApp()
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const wants = useWants(dates, blocks)
  if (!wants.length) return null
  return (
    <button type="button" className="place" title={`Finds open time for ${[...new Set(wants.map((w) => w.title))].join(', ')}`} onClick={() => void run(placeAll(wants, now, hours))}>
      <Icon name="star" />Place {wants.length}
    </button>
  )
}

/** Everything that could fill the day, by type, what is starred first. */
export function Todo(p: {
  blocks: Block[]; date: string; minute: number
  /** Every day in view, when that is more than one. */
  dates?: string[]
  dragging: Dragging
}) {
  const tabs = useTabs() ?? []
  const activities = useRows('activities')
  const stars = useStars()
  const dates = p.dates ?? [p.date]
  const wants = useWants(dates, p.blocks)
  // Something already given a time on another day is not offered again.
  const all = withAhead(p.blocks, dates, useAhead())
  const [chosen, setChosen] = useState<string | null>(null)
  const tab = tabs.find((t) => t.id === chosen)
  if (!activities || !stars) return null
  const at = new Map(activities.map((a) => [a.id, standing(stars, a, dates)]))
  const first = new Set(activities.filter((a) => at.get(a.id) && !at.get(a.id)!.met).map((a) => a.id))
  const timeless = countWants(wants)
  const shown = tab ? activities.filter((a) => a.tabId === tab.id) : activities
  const { lists, planned } = todoGroups(shown, tabs, all, p.date, p.minute, first)
  // What stays on its list says when it next comes up.
  const next = (a: Activity) => p.blocks.find((b) => b.activityId === a.id && !b.done) ?? p.blocks.find((b) => b.activityId === a.id)
  return (
    <div className="todo-list">
      <div className="filter" role="group" aria-label="Show">
        <button type="button" aria-pressed={!tab} onClick={() => setChosen(null)}>All</button>
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab?.id === t.id} onClick={() => setChosen(t.id)}>{t.name}</button>
        ))}
      </div>
      {lists.map((l) => (
        <section key={l.tab.id} aria-label={l.tab.name}>
          <h3>{l.tab.name}</h3>
          <ul>{l.rows.map((a) => <Row key={a.id} activity={a} block={next(a)} star={at.get(a.id) ?? null} untimed={timeless.get(a.id)} dragging={p.dragging} />)}</ul>
        </section>
      ))}
      {planned.length > 0 && (
        <section aria-label="Planned">
          <h3>Planned</h3>
          <ul>{planned.map(({ activity, block }) => <Row key={activity.id} activity={activity} block={block} planned star={null} dragging={p.dragging} />)}</ul>
        </section>
      )}
      {!lists.length && !planned.length && <p className="key">Nothing waiting. <a href="#tasks">Open Tasks</a></p>}
    </div>
  )
}

/** What a day still asks for, and what it asked for in all. */
export function useAsked(date: string) {
  const stars = useStars()
  if (!stars) return null
  const starred = stars.daily.activities.filter((a) => stars.on(a, date)).sort(starredFirst(new Set()))
  const habits = habitsOn(stars.daily, date)
  const open = starred.filter((a) => !stars.on(a, date)!.met).length
  return { stars, starred, left: open + habits.left, total: starred.length + habits.total }
}

/** On a phone: the day's habits and what is starred, to tick. */
export function DaySheet({ date, blocks }: { date: string; blocks: Block[] }) {
  const asked = useAsked(date)
  const tabs = useTabs() ?? []
  const wants = useWants([date], blocks)
  if (!asked) return null
  const { stars, starred } = asked
  const timeless = countWants(wants)
  return (
    <div className="day-sheet">
      <Habits date={date} blocks={blocks} />
      {starred.length > 0 && (
        <section className="todo-list" aria-label="Starred">
          {tabs.map((t) => [t, starred.filter((a) => a.tabId === t.id)] as const).filter(([, rows]) => rows.length).map(([t, rows]) => (
            <section key={t.id} aria-label={t.name}>
              <h3>{t.name}</h3>
              <ul>{rows.map((a) => <Row key={a.id} activity={a} block={blocks.find((b) => b.activityId === a.id)} star={stars.on(a, date)} untimed={timeless.get(a.id)} />)}</ul>
            </section>
          ))}
        </section>
      )}
      <PlaceAll dates={[date]} blocks={blocks} />
    </div>
  )
}
