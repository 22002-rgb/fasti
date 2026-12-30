import { useLiveQuery } from 'dexie-react-hooks'
import { type PointerEvent, useState } from 'react'
import { dueOf, todoGroups } from '../../shared/activities'
import type { Activity, Block } from '../../shared/records'
import { mustsOn } from '../../shared/daily'
import { DAY_NAMES, formatTime, SNAP, weekday } from '../../shared/time'
import { Due, Lead } from '../cards/ActivityCard'
import { db } from '../data/db'
import type { useBlockDrag } from '../plan/useBlockDrag'
import { useApp, useRows, useTabs } from '../ui/app'
import { useDaily } from './useDaily'

/** What to say beside a task: when it is planned, when it is due, or how far along it is. */
function Beside({ activity: a, block }: { activity: Activity; block?: Block }) {
  const { now, date } = useApp()
  const due = dueOf(a)
  const steps = a.checklist.length > 0 && `${a.checklist.filter((s) => s.done).length}/${a.checklist.length}`
  return (
    <>
      {steps && <small>{steps}</small>}
      {block ? <small>{block.date !== date && `${DAY_NAMES[weekday(block.date)]} `}{formatTime(block.startMin)}</small>
        : due && <Due date={due} today={now.date} />}
    </>
  )
}

/** Drag it onto the day, tick it, or press it to see its notes. Changing it happens in Tasks. */
function Row(p: { activity: Activity; block?: Block; planned?: boolean; dragging: ReturnType<typeof useBlockDrag> }) {
  const { open } = useApp()
  const { activity: a, block } = p
  return (
    <li className="todo" data-quiet={p.planned || block?.done ? '' : undefined}>
      <Lead activity={a} doneToday={block?.done} />
      <button
        type="button"
        className="todo-body"
        onPointerDown={(e: PointerEvent<HTMLElement>) =>
          p.dragging.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: SNAP }, 'move')}
        onClick={() => !p.dragging.suppressClick.current && open({ kind: 'activity', id: a.id })}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span>{a.title}</span>
        <Beside activity={a} block={block} />
      </button>
    </li>
  )
}

/** Everything that could fill the day, what is due first. */
export function Todo(p: {
  blocks: Block[]; date: string; minute: number
  /** Every day in view, when that is more than one. */
  dates?: string[]
  dragging: ReturnType<typeof useBlockDrag>
}) {
  const { now } = useApp()
  const tabs = useTabs() ?? []
  const activities = useRows('activities')
  const daily = useDaily()
  const [chosen, setChosen] = useState<string | null>(null)
  // Something already given a time on another day is not offered again.
  const elsewhere = useLiveQuery(
    () => db.blocks.where('date').aboveOrEqual(now.date).filter((b) => b.deletedAt === null && !!b.activityId).toArray(), [now.date]) ?? []
  const here = new Set(p.blocks.map((b) => b.id))
  const all = [...p.blocks, ...elsewhere.filter((b) => b.date !== p.date && !here.has(b.id))]
  const tab = tabs.find((t) => t.id === chosen)
  if (!activities || !daily) return null
  // Starred ones are above, under Must do.
  const above = new Set((p.dates ?? [p.date]).flatMap((d) => mustsOn(d, now.date, daily)).map((m) => m.id))
  const shown = tab ? activities.filter((a) => a.tabId === tab.id) : activities
  const { due, lists, planned } = todoGroups(shown, tabs, all, p.date, p.minute, above)
  // A routine or project keeps its place on its list, and says when it next comes up.
  const next = (a: Activity) => p.blocks.find((b) => b.activityId === a.id && !b.done) ?? p.blocks.find((b) => b.activityId === a.id)
  const group = (title: string, rows: Activity[]) => (
    <section key={title} aria-label={title}>
      <h3>{title}</h3>
      <ul>{rows.map((a) => <Row key={a.id} activity={a} block={a.kind === 'task' ? undefined : next(a)} dragging={p.dragging} />)}</ul>
    </section>
  )
  return (
    <div className="todo-list">
      <div className="filter" role="group" aria-label="Show">
        <button type="button" aria-pressed={!tab} onClick={() => setChosen(null)}>All</button>
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab?.id === t.id} onClick={() => setChosen(t.id)}>{t.name}</button>
        ))}
      </div>
      {due.length > 0 && group('Due', due)}
      {lists.map((l) => group(l.tab.name, l.rows))}
      {planned.length > 0 && (
        <section aria-label="Planned">
          <h3>Planned</h3>
          <ul>{planned.map(({ activity, block }) => <Row key={activity.id} activity={activity} block={block} planned dragging={p.dragging} />)}</ul>
        </section>
      )}
      {!due.length && !lists.length && !planned.length && <p className="key">Nothing waiting. <a href="#tasks">Open Tasks</a></p>}
    </div>
  )
}
