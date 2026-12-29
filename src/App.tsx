import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar } from './calendar/Calendar'
import { Cards } from './cards/Cards'
import type { UndoStep } from './data/store'
import { startSync } from './data/sync'
import { Goals } from './pages/Goals'
import { Patterns } from './pages/Patterns'
import { Review } from './pages/Review'
import { Settings } from './pages/Settings'
import { Tasks } from './pages/Tasks'
import { Today } from './today/Today'
import { type Adding, type App as AppValue, AppContext, type CardRef, type Draft, useChanges, usePage } from './ui/app'
import { QuickAdd } from './ui/QuickAdd'
import { Search } from './ui/Search'
import { Shell } from './ui/Shell'
import { startUpdates } from './ui/update'
import { useNow } from './ui/useNow'

const SCREENS = {
  today: Today, calendar: Calendar, tasks: Tasks, goals: Goals, patterns: Patterns, review: Review, settings: Settings,
}
type Over = { kind: 'card'; card: CardRef } | { kind: 'add'; from: Adding; key: number } | { kind: 'search' } | null

export function App() {
  const now = useNow()
  const { page, view } = usePage()
  // null means "today", so the screen follows the day as it turns at 5am.
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? now.date
  // One thing at a time sits over the screen.
  const [over, setOver] = useState<Over>(null)
  const [draft, setDraft] = useState<Draft | null>(null)

  const goDay = useCallback((d: string) => {
    setChosen(d === now.date ? null : d)
    setOver(null)
    location.hash = 'today'
  }, [now.date])
  const showUndone = useCallback((step: UndoStep) => {
    if (step.date && step.date !== date && page === 'today') goDay(step.date)
  }, [date, page, goDay])
  const { run, undoLast, canUndo, note, setNote, say } = useChanges(showUndone)

  const open = useCallback((card: CardRef | null) => setOver(card && { kind: 'card', card }), [])
  const add = useCallback((from: Adding) => setOver({ kind: 'add', from, key: Date.now() }), [])
  const search = useCallback(() => setOver({ kind: 'search' }), [])
  const close = useCallback(() => setOver(null), [])

  useEffect(startSync, [])
  useEffect(startUpdates, [])
  useEffect(() => {
    // Ask the browser not to clear Fasti when the device runs low on space.
    if (canUndo) void navigator.storage?.persist?.()
  }, [canUndo])
  useEffect(() => {
    // "Add" on the installed app's icon menu opens straight into quick add.
    const jump = () => {
      if (location.hash !== '#add') return
      history.replaceState(null, '', '#today')
      add({})
    }
    jump()
    window.addEventListener('hashchange', jump)
    return () => window.removeEventListener('hashchange', jump)
  }, [add])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      const command = e.ctrlKey || e.metaKey
      if (command && key === 'k') {
        e.preventDefault()
        return search()
      }
      if ((e.target as HTMLElement).matches?.('input:not([type=radio], [type=checkbox]), select, textarea')) return
      if (command && !e.shiftKey && key === 'z') {
        e.preventDefault()
        return void undoLast()
      }
      if (command || e.altKey) return
      if (key === 'n') {
        e.preventDefault()
        add(page === 'today' ? { date } : {})
      }
      if (key === '/') {
        e.preventDefault()
        search()
      }
      if (key === 't') goDay(now.date)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoLast, search, add, goDay, page, date, now.date])

  const card = over?.kind === 'card' ? over.card : null
  const value = useMemo<AppValue>(
    () => ({ now, date, goDay, run, undoLast, canUndo, say, card, open, add, search, draft, setDraft }),
    [now, date, goDay, run, undoLast, canUndo, say, card, open, add, search, draft],
  )
  const Screen = SCREENS[page]
  return (
    <AppContext.Provider value={value}>
      <Shell page={page} view={view} />
      <div className="screen"><Screen view={view} /></div>
      <Cards />
      {over?.kind === 'add' && <QuickAdd key={over.key} from={over.from} onClose={close} />}
      {over?.kind === 'search' && <Search onClose={close} />}
      <div className="notice" hidden={!note}>
        <p role="status">{note?.message}</p>
        {note?.action && <button type="button" onClick={() => { setNote(null); note.action!.run() }}>{note.action.label}</button>}
        {note?.undo && canUndo && <button type="button" onClick={() => void undoLast()}>Undo</button>}
      </div>
    </AppContext.Provider>
  )
}
