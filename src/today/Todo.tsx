import { type PointerEvent, useMemo } from 'react'
import type { Star } from '../../shared/daily'
import { dueOf, starredFirst, todoGroups } from '../../shared/activities'
import type { Activity, Block } from '../../shared/records'
import { byId, holds, landsAt, membersOf } from '../../shared/groups'
import { DAY_NAMES, dayLabel, formatTime, weekday } from '../../shared/time'
import { Due, Lead } from '../cards/ActivityCard'
import { setKept } from '../data/daily'
import type { useBlockDrag } from '../plan/useBlockDrag'
import { useApp, useRows, useTabs } from '../ui/app'
import { Fold } from '../ui/Fold'
import { Icon } from '../ui/Icon'
import { habitsOn, Habits } from './Habits'
import { type Stars, useAhead, useStars, withAhead } from './useDaily'

type Dragging = ReturnType<typeof useBlockDrag>
/** The first of the days given on which something is still wanted, and how it stands there. */
function standing(stars: Stars, a: Activity, dates: string[]): Star | null {
  const all = dates.map((d) => stars.on(a, d)).filter((s) => s !== null)
  return all.find((s) => !s.met) ?? all[0] ?? null
}

const useTasksById = () => {
  const all = useRows('activities')
  return useMemo(() => byId(all ?? []), [all])
}

/** What to say beside a task: how it stands, then when it is planned or due. */
function Beside({ activity: a, date, block, star }: { activity: Activity; date: string; block?: Block; star: Star | null }) {
  const { now } = useApp()
  const due = dueOf(a)
  const inside = membersOf(a, useTasksById()).filter((m) => m.doneAt === null).length
  return (
    <>
      {star?.late && <small data-late="">since {dayLabel(a.star!, now.date)}</small>}
      {star?.week && <small title="Days this week">{star.week.done} of {star.week.of}</small>}
      {inside > 0 && <small>{inside} {inside === 1 ? 'task' : 'tasks'}</small>}
      {block ? <small>{block.date !== date && `${DAY_NAMES[weekday(block.date)]} `}{formatTime(block.startMin)}</small>
        : due && <Due date={due} today={now.date} />}
      {star && <i className="star-mark" data-met={star.met ? '' : undefined} title="Starred"><Icon name="star" /></i>}
    </>
  )
}

/** Drag it onto the day, tick it, or press it to see its notes. Changing it happens in Tasks. */
function Row(p: { activity: Activity; date: string; block?: Block; planned?: boolean; star: Star | null; stars: Stars; dragging?: Dragging }) {
  const { open, run, now } = useApp()
  const { activity: a, date, block, star } = p
  const all = useTasksById()
  // A routine or project can be ticked for the day without ever having had a time.
  const kept = a.kind !== 'task' && !!p.stars.daily.kept.get(a.id)?.has(date)
  return (
    <li className="todo" data-quiet={p.planned || kept ? '' : undefined}>
      <Lead activity={a} doneToday={kept} onDay={date <= now.date ? () => void run(setKept(a, date, !kept)) : undefined} />
      <button
        type="button"
        className="todo-body"
        onPointerDown={(e: PointerEvent<HTMLElement>) =>
          p.dragging?.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: landsAt(a, all) }, 'move')}
        onClick={() => !p.dragging?.suppressClick.current && open({ kind: 'activity', id: a.id })}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span>{a.title}</span>
        <Beside activity={a} date={date} block={block} star={star} />
      </button>
    </li>
  )
}

/** How many starred tasks a list shows while it is shut. */
const FEW = 3

/** Everything that could fill the day, list by list: what is starred, then the rest once a list is opened. */
export function Todo(p: {
  blocks: Block[]; date: string; minute: number
  /** Every day in view, when that is more than one. */
  dates?: string[]
  dragging: Dragging
}) {
  const tabs = useTabs() ?? []
  const activities = useRows('activities')
  const stars = useStars()
  const { now } = useApp()
  const dates = p.dates ?? [p.date]
  // Something already given a time on another day is not offered again.
  const all = withAhead(p.blocks, dates, useAhead())
  if (!activities || !stars) return null
  const at = new Map(activities.map((a) => [a.id, standing(stars, a, dates)]))
  const first = new Set(activities.filter((a) => at.get(a.id) && !at.get(a.id)!.met).map((a) => a.id))
  const { lists, planned } = todoGroups(activities, tabs, all, p.date, p.minute, first)
  // What stays on its list says when it next comes up.
  const next = (a: Activity) => p.blocks.find((b) => holds(b, a.id) && !b.done) ?? p.blocks.find((b) => holds(b, a.id))
  return (
    <div className="todo-list">
      {lists.map(({ tab, rows }) => {
        const few = Math.min(FEW, rows.filter((a) => first.has(a.id)).length)
        const due = rows.slice(few).filter((a) => (dueOf(a) ?? '9') <= now.date).length
        return (
          <Fold key={tab.id} id={tab.id} name={tab.name} items={rows} few={few} alert={due ? `${due} due` : undefined}>
            {(a) => <Row key={a.id} activity={a} date={p.date} block={next(a)} star={at.get(a.id) ?? null} stars={stars} dragging={p.dragging} />}
          </Fold>
        )
      })}
      {planned.length > 0 && (
        <Fold id="planned" name="Planned" items={planned} few={0}>
          {({ activity: a, block }) => <Row key={a.id} activity={a} date={p.date} block={block} planned star={null} stars={stars} dragging={p.dragging} />}
        </Fold>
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
  if (!asked) return null
  const { stars, starred } = asked
  return (
    <div className="day-sheet">
      <Habits date={date} />
      {starred.length > 0 && (
        <section className="todo-list" aria-label="Starred">
          {tabs.map((t) => [t, starred.filter((a) => a.tabId === t.id)] as const).filter(([, rows]) => rows.length).map(([t, rows]) => (
            <section key={t.id} aria-label={t.name}>
              <h3>{t.name}</h3>
              <ul>{rows.map((a) => <Row key={a.id} activity={a} date={date} block={blocks.find((b) => holds(b, a.id))} star={stars.on(a, date)} stars={stars} />)}</ul>
            </section>
          ))}
        </section>
      )}
    </div>
  )
}
