import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { parse } from '../../shared/parse'
import { resolveDay } from '../../shared/ordo'
import { isShown } from '../../shared/records'
import { padOf } from '../../shared/activities'
import { notesText } from '../../shared/notes'
import { useBooks } from '../data/useBooks'
import { addDays, dayLabel, formatTime } from '../../shared/time'
import { useEditTask } from '../cards/ActivityCard'
import { db } from '../data/db'
import { loadPlan } from '../data/store'
import { useApp, useRows, useTabs, useWhenReady } from './app'
import { Icon, type IconName } from './Icon'
import { Panel } from './Panel'

interface Hit { key: string; icon: IconName; label: string; more?: string; run: () => void }

/** Everything in one box: go somewhere, find something, or do something. */
export function Search({ onClose }: { onClose: () => void }) {
  const { now, goDay, open, add, undoLast, canUndo } = useApp()
  const { edit } = useEditTask()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const tabs = useTabs() ?? []
  const savedActivities = useRows('activities')
  const savedGoals = useRows('campaigns')
  const activities = savedActivities ?? []
  const goals = savedGoals ?? []
  const events = (useRows('events') ?? []).filter(isShown)
  const books = useBooks() ?? []
  const q = text.trim().toLowerCase()
  // Saved blocks, and repeated ones for the next fortnight, nearest to today first.
  const savedBlocks = useLiveQuery(async () => {
    const [saved, plan] = await Promise.all([db.blocks.toArray(), loadPlan()])
    const last = addDays(now.date, 14)
    const byDate = Map.groupBy(saved, (b) => b.date)
    const near = []
    for (let d = now.date; d <= last; d = addDays(d, 1)) near.push(...resolveDay(d, byDate.get(d) ?? [], plan).blocks)
    const live = saved.filter((b) => b.deletedAt === null)
    return [
      ...near,
      ...live.filter((b) => b.date > last).sort((a, b) => a.date.localeCompare(b.date)),
      ...live.filter((b) => b.date < now.date).sort((a, b) => b.date.localeCompare(a.date)),
    ]
  }, [now.date])
  const blocks = savedBlocks ?? []

  const hits = useMemo(() => {
    const go = (hash: string) => () => (location.hash = hash)
    const places: Hit[] = [
      ['today', 'Today', 'today'], ['calendar', 'Calendar', 'calendar'], ['tasks', 'Tasks', 'tasks'], ['goals', 'Goals', 'goals'],
      ['reading', 'Reading list', 'book'], ['days', 'Day types', 'days'], ['review', 'Weekly review', 'review'], ['settings', 'Settings', 'settings'],
    ].map(([hash, label, icon]) => ({ key: hash, label, icon: icon as IconName, run: go(hash) }))
    if (!q) return [...places, ...(canUndo ? [{ key: 'undo', icon: 'undo' as const, label: 'Undo last change', run: () => void undoLast() }] : [])]
    const has = (...s: string[]) => s.some((x) => x.toLowerCase().includes(q))
    const out: Hit[] = []
    const p = parse(text, { today: now.date, tabs })
    if (p.date && !p.title) out.push({ key: 'day', icon: 'today', label: `Go to ${dayLabel(p.date, now.date)}`, run: () => goDay(p.date!) })
    out.push(...places.filter((x) => has(x.label)))
    out.push(...activities
      .filter((a) => has(a.title, notesText(padOf(a)), ...a.checklist.map((c) => c.text)))
      .sort((a, b) => Number(a.doneAt !== null) - Number(b.doneAt !== null) || Number(!has(a.title)) - Number(!has(b.title)))
      .slice(0, 8)
      .map((a) => ({
        key: a.id, icon: a.doneAt === null ? 'tasks' as const : 'check' as const, label: a.title,
        more: a.doneAt === null ? tabs.find((t) => t.id === a.tabId)?.name : 'Done',
        run: () => edit(a),
      })))
    out.push(...[...new Map(blocks.filter((b) => has(b.label)).map((b) => [b.label, b] as const).reverse()).values()].reverse().slice(0, 6).map((b) => ({
      key: `${b.id} ${b.date}`, icon: 'today' as const, label: b.label, more: `${dayLabel(b.date, now.date)}, ${formatTime(b.startMin)}`,
      run: () => { goDay(b.date); open({ kind: 'block', id: b.id, date: b.date }) },
    })))
    out.push(...goals.filter((g) => has(g.title, g.victory)).slice(0, 5).map((g) => ({
      key: g.id, icon: 'goals' as const, label: g.title, more: g.status === 'won' ? 'Achieved' : 'Goal', run: go(`goals/${g.id}`),
    })))
    out.push(...books.filter((b) => has(b.title, b.author)).slice(0, 5).map((b) => ({
      key: b.id, icon: 'book' as const, label: b.title, more: b.author || 'Book', run: go(`reading/${b.id}`),
    })))
    out.push(...events.filter((e) => has(e.title)).slice(0, 5).map((e) => ({
      key: e.id, icon: 'calendar' as const, label: e.title, more: dayLabel(e.startDate, now.date), run: () => goDay(e.startDate),
    })))
    if (!(p.date && !p.title)) out.push({ key: 'add', icon: 'add', label: `Add "${text.trim()}"`, run: () => add({ text: text.trim() }) })
    return out
  }, [q, text, tabs, activities, goals, events, books, blocks, now.date, canUndo])

  const on = Math.min(at, hits.length - 1)
  const choose = (h: Hit) => {
    onClose()
    h.run()
  }
  const chooseFirst = useWhenReady(!!(savedActivities && savedGoals && savedBlocks), () => hits[on] && choose(hits[on]))
  return (
    <Panel title="Search" onClose={onClose} centred bare>
      <div className="search">
        <input
          autoFocus
          role="combobox"
          aria-label="Search or jump to"
          aria-expanded="true"
          aria-controls="hits"
          aria-activedescendant={hits[on] && `hit-${on}`}
          placeholder="Search, or jump to a day"
          autoComplete="off"
          value={text}
          onChange={(e) => { setText(e.target.value); setAt(0) }}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (step) {
              e.preventDefault()
              const next = (on + step + hits.length) % hits.length
              setAt(next)
              document.getElementById(`hit-${next}`)?.scrollIntoView({ block: 'nearest' })
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              chooseFirst()
            }
          }}
        />
        <ul id="hits" role="listbox" aria-label="Results">
          {hits.map((h, i) => (
            <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === on} onPointerMove={() => setAt(i)} onClick={() => choose(h)}>
              <Icon name={h.icon} /><span>{h.label}</span>{h.more && <small>{h.more}</small>}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}
