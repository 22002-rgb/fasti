import { type KeyboardEvent, useState } from 'react'
import { byDue } from '../../shared/activities'
import { byId, insideAny, membersOf } from '../../shared/groups'
import type { Activity } from '../../shared/records'
import { type Joining, moveBefore, putInside, takeOut } from '../data/groups'
import { useApp, useRows, useTabs } from '../ui/app'
import { Icon } from '../ui/Icon'

const MOST = 8
/** The tasks inside one, in order. A name typed is one already there, or else a new one. */
export function InsideFields(p: {
  inside: Joining[]
  /** The list it is on, whose tasks are offered first. */
  tabId: string
  self?: string
  onAdd: (j: Joining) => void
  onRemove: (at: number) => void
  onUp: (at: number) => void
}) {
  const activities = useRows('activities') ?? []
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const all = byId(activities)
  const taken = new Set(p.inside.map((j) => j.id))
  const elsewhere = insideAny(activities)
  const free = activities
    .filter((a) => a.doneAt === null && a.id !== p.self && !taken.has(a.id) && a.kind !== 'project' && !membersOf(a, all).length)
    .sort((a, b) => Number(elsewhere.has(a.id)) - Number(elsewhere.has(b.id)) || Number(b.tabId === p.tabId) - Number(a.tabId === p.tabId) || byDue(a, b))
  const typed = text.trim().toLowerCase()
  const offered = free.filter((a) => (typed ? a.title.toLowerCase().includes(typed) : a.tabId === p.tabId && !elsewhere.has(a.id))).slice(0, MOST)
  const add = (j: Joining) => {
    p.onAdd(j)
    setText('')
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    // Enter adds this one. With nothing typed it goes on to add the whole thing.
    if (typed) {
      e.preventDefault()
      const known = free.find((a) => a.title.toLowerCase() === typed)
      add(known ? { id: known.id, title: known.title } : { title: text.trim() })
    }
  }
  return (
    <div className="field inside-fields" role="group" aria-label="Tasks inside">
      <span>Tasks inside</span>
      {p.inside.length > 0 && (
        <ol>
          {p.inside.map((j, i) => (
            <li key={j.id ?? `${j.title} ${i}`}>
              <span>{j.title}</span>
              <button type="button" className="icon-button" disabled={i === 0} aria-label={`Move ${j.title} up`} title="Move up" onClick={() => p.onUp(i)}><Icon name="up" /></button>
              <button type="button" className="icon-button" aria-label={`Take out ${j.title}`} title="Take out" onClick={() => p.onRemove(i)}><Icon name="close" /></button>
            </li>
          ))}
        </ol>
      )}
      <input
        aria-label="Put a task inside" placeholder="Add a task" maxLength={300} autoComplete="off" value={text}
        onFocus={() => setOpen(true)} onChange={(e) => setText(e.target.value)} onKeyDown={key}
      />
      {(open || !!typed) && offered.length > 0 && (
        <div className="chips" role="group" aria-label="Tasks to put inside">
          {offered.map((a) => <button key={a.id} type="button" onClick={() => add({ id: a.id, title: a.title })}>{a.title}</button>)}
        </div>
      )}
    </div>
  )
}

/** The same for a task already saved, where each change is kept as it is made. */
export function GroupFields({ activity: a }: { activity: Activity }) {
  const { run } = useApp()
  const tab = useTabs()?.find((t) => t.id === a.tabId)
  const activities = useRows('activities')
  if (!activities || !tab) return null
  const holder = activities.find((x) => x.parts?.includes(a.id) && x.doneAt === null)
  if (holder) return <p className="key">Inside {holder.title}</p>
  const members = membersOf(a, byId(activities))
  return (
    <InsideFields
      inside={members} tabId={a.tabId} self={a.id}
      onAdd={(j) => void run(putInside(a, j, tab))}
      onRemove={(i) => void run(takeOut(a, members[i]))}
      onUp={(i) => void run(moveBefore(a, members[i], members[i - 1]))}
    />
  )
}
