import { type PointerEvent, useState } from 'react'
import { todoGroups } from '../../shared/activities'
import type { Activity, Block } from '../../shared/records'
import { DAY_NAMES, dayLabel, formatLength, formatTime, weekday } from '../../shared/time'
import { Tick, useFinish } from '../cards/ActivityCard'
import { usePlace } from '../cards/Cards'
import { useApp, useRows, useTabs } from '../ui/app'
import { Icon } from '../ui/Icon'
import type { useBlockDrag } from '../plan/useBlockDrag'

/** The circle finishes a task. A routine stays on its list, so it shows whether today's is done. */
export function Lead({ activity: a, doneToday }: { activity: Activity; doneToday?: boolean }) {
  const finish = useFinish()
  if (a.kind === 'task' || a.doneAt !== null)
    return <Tick label={a.title} done={a.doneAt !== null} onToggle={() => void finish(a, a.doneAt === null)} />
  return (
    <span className="lead" title={doneToday ? 'Done today' : 'Routine: stays on its list'}>
      <Icon name={doneToday ? 'check' : 'repeat'} />
    </span>
  )
}

export const Due = ({ date, today }: { date: string; today: string }) => (
  <small data-late={date <= today ? '' : undefined}>{date < today ? `Overdue, ${dayLabel(date, today)}` : dayLabel(date, today)}</small>
)

function Row(p: { activity: Activity; block?: Block; dates?: string[]; dragging: ReturnType<typeof useBlockDrag> }) {
  const { now, open } = useApp()
  const place = usePlace(p.dates)
  const { activity: a, block } = p
  return (
    <li className="todo" data-quiet={block ? '' : undefined}>
      <Lead activity={a} doneToday={block?.done} />
      <button
        type="button"
        className="todo-body"
        onPointerDown={(e: PointerEvent<HTMLElement>) =>
          p.dragging.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: a.defaultLength }, 'move')}
        onClick={() => !p.dragging.suppressClick.current && open({ kind: 'activity', id: a.id })}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span>{a.title}</span>
        {block ? <small>{block.date !== now.date && p.dates && `${DAY_NAMES[weekday(block.date)]} `}{formatTime(block.startMin)}</small>
          : a.dueDate ? <Due date={a.dueDate} today={now.date} /> : <small>{formatLength(a.defaultLength)}</small>}
      </button>
      {!block && (
        <button type="button" className="icon-button" aria-label={`Place ${a.title}`} title="Place in the next gap" onClick={() => void place(a)}>
          <Icon name="place" />
        </button>
      )}
    </li>
  )
}

/** Everything that could fill the day, most urgent first. */
export function Todo(p: {
  blocks: Block[]; date: string; minute: number
  /** The days on screen, when there are several to place things on. */
  dates?: string[]
  dragging: ReturnType<typeof useBlockDrag>
}) {
  const { add, open } = useApp()
  const tabs = useTabs() ?? []
  const activities = useRows('activities') ?? []
  const [chosen, setChosen] = useState<string | null>(null)
  const tab = tabs.find((t) => t.id === chosen)
  const shown = tab ? activities.filter((a) => a.tabId === tab.id) : activities
  const { next, anytime, planned } = todoGroups(shown, tabs, p.blocks, p.date, p.minute)
  const group = (title: string, rows: Activity[]) => rows.length > 0 && (
    <section aria-label={title}>
      <h3>{title}</h3>
      <ul>{rows.map((a) => <Row key={a.id} activity={a} dates={p.dates} dragging={p.dragging} />)}</ul>
    </section>
  )
  return (
    <div className="todo-list">
      <div className="filter" role="group" aria-label="Show">
        <button type="button" aria-pressed={!tab} onClick={() => setChosen(null)}>All</button>
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab?.id === t.id} onClick={() => setChosen(t.id)}>{t.name}</button>
        ))}
        <button type="button" className="icon-button" aria-label="Edit lists" title="Edit lists" onClick={() => open({ kind: 'lists' })}><Icon name="more" /></button>
      </div>
      {group('Next', next)}
      {group('Anytime', anytime)}
      {planned.length > 0 && (
        <section aria-label="Planned">
          <h3>Planned</h3>
          <ul>{planned.map(({ activity, block }) => <Row key={activity.id} activity={activity} block={block} dates={p.dates} dragging={p.dragging} />)}</ul>
        </section>
      )}
      <button type="button" className="quiet" onClick={() => add({ tabId: tab?.id })}><Icon name="add" />Add a to-do</button>
    </div>
  )
}
