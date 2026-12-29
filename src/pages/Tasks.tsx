import { useLiveQuery } from 'dexie-react-hooks'
import type { ReactNode } from 'react'
import { byDue, todoGroups } from '../../shared/activities'
import type { Activity } from '../../shared/records'
import { addDays, dayLabel, formatLength } from '../../shared/time'
import { useSaveActivity } from '../cards/ActivityCard'
import { usePlace } from '../cards/Cards'
import { blocksOn } from '../data/store'
import { Due, Lead } from '../today/Todo'
import { useApp, useRows, useTabs } from '../ui/app'
import { SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'

/** Tick, rename and re-date without opening anything. */
function Row({ activity: a, list }: { activity: Activity; list?: string }) {
  const { now, open } = useApp()
  const save = useSaveActivity(a)
  const place = usePlace()
  const done = a.doneAt !== null
  return (
    <li className="task" data-quiet={done ? '' : undefined}>
      <Lead activity={a} />
      <SavedText label={`Rename ${a.title}`} hideLabel required value={a.title} onSave={(title) => save({ title })} />
      {list && <small className="wide-only">{list}</small>}
      {!done && (
        <>
          <small className="wide-only">{formatLength(a.defaultLength)}</small>
          <button type="button" className="when-button" aria-label={`Due date of ${a.title}`} onClick={() => open({ kind: 'due', id: a.id })}>
            {a.dueDate ? <Due date={a.dueDate} today={now.date} /> : <Icon name="calendar" />}
          </button>
          <button type="button" className="icon-button wide-only" aria-label={`Place ${a.title}`} title="Place in the next gap" onClick={() => void place(a)}><Icon name="place" /></button>
        </>
      )}
      <button type="button" className="icon-button" aria-label={`Open ${a.title}`} title="Details" onClick={() => open({ kind: 'activity', id: a.id })}><Icon name="more" /></button>
    </li>
  )
}

export function Tasks({ view }: { view: string }) {
  const { now, add, open } = useApp()
  const tabs = useTabs()
  const all = useRows('activities')
  const blocks = useLiveQuery(() => blocksOn(now.date), [now.date]) ?? []
  if (!tabs || !all) return null
  const live = all.filter((a) => a.doneAt === null)
  const nameOf = (a: Activity) => tabs.find((t) => t.id === a.tabId)?.name
  const tab = tabs.find((t) => t.id === view)
  const views = [['', 'All'], ['soon', 'Today'], ['upcoming', 'Upcoming'], ...tabs.map((t) => [t.id, t.name]), ['done', 'Done']]
  const title = views.find(([id]) => id === view)?.[1] ?? 'All'

  const groups: { name: string; rows: Activity[]; list?: boolean }[] = (() => {
    if (tab) return [{ name: '', rows: live.filter((a) => a.tabId === tab.id).sort(byDue) }]
    if (view === 'soon') {
      const { next, planned } = todoGroups(all, tabs, blocks, now.date, now.minute)
      return [{ name: 'Next', rows: next, list: true }, { name: 'Planned', rows: planned.map((p) => p.activity), list: true }]
    }
    if (view === 'upcoming') {
      const dated = live.filter((a) => a.dueDate !== null).sort(byDue)
      const late = dated.filter((a) => a.dueDate! < now.date)
      const days = Map.groupBy(dated.filter((a) => a.dueDate! >= now.date), (a) => a.dueDate!)
      return [{ name: 'Overdue', rows: late, list: true }, ...[...days].map(([d, rows]) => ({ name: dayLabel(d, now.date), rows, list: true }))]
    }
    if (view === 'done') {
      const done = all.filter((a) => a.doneAt !== null).sort((a, b) => b.doneAt! - a.doneAt!)
      const week = new Date(`${addDays(now.date, -7)}T00:00:00`).getTime()
      return [
        { name: 'Last seven days', rows: done.filter((a) => a.doneAt! >= week), list: true },
        { name: 'Earlier', rows: done.filter((a) => a.doneAt! < week).slice(0, 100), list: true },
      ]
    }
    return tabs.map((t) => ({ name: t.name, rows: live.filter((a) => a.tabId === t.id).sort(byDue) }))
  })().filter((g) => g.rows.length)

  const addHere = () => add({
    tabId: tab?.id, ...(view === 'soon' && { due: now.date }),
  })
  const empty: ReactNode = view === 'done' ? 'Finished to-dos gather here.' : 'Nothing here.'
  return (
    <>
      <Bar title={title === 'All' ? 'Tasks' : title}>
        <nav className="filter" aria-label="Task views">
          {views.map(([id, name]) => (
            <a key={id} href={`#tasks${id && `/${encodeURIComponent(id)}`}`} aria-current={title === name ? 'page' : undefined}>{name}</a>
          ))}
          <button type="button" className="icon-button" aria-label="Edit lists" title="Edit lists" onClick={() => open({ kind: 'lists' })}><Icon name="more" /></button>
        </nav>
      </Bar>
      <main className="page tasks">
        {view !== 'done' && (
          <button type="button" className="add-row" onClick={addHere}><Icon name="add" />Add a to-do{tab && ` to ${tab.name}`}</button>
        )}
        {groups.map((g) => (
          <section key={g.name} aria-label={g.name || title}>
            {g.name && <h2>{g.name}</h2>}
            <ul>{g.rows.map((a) => <Row key={a.id} activity={a} list={g.list ? nameOf(a) : undefined} />)}</ul>
          </section>
        ))}
        {groups.length === 0 && <p className="empty">{empty}</p>}
      </main>
    </>
  )
}
