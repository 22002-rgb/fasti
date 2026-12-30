import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar } from './calendar/Calendar'
import { Cards } from './cards/Cards'
import type { UndoStep } from './data/store'
import { startSync } from './data/sync'
import { Days } from './pages/Days'
import { Goals } from './pages/Goals'
import { Reading } from './pages/Reading'
import { Review } from './pages/Review'
import { Settings } from './pages/Settings'
import { Tasks } from './pages/Tasks'
import { Today } from './today/Today'
import { type Adding, type App as AppValue, AppContext, type CardRef, type Draft, useChanges, usePage, usePhone } from './ui/app'
import { QuickAdd } from './ui/QuickAdd'
import { Search } from './ui/Search'
import { Shell } from './ui/Shell'
import { startUpdates } from './ui/update'
import { useNow } from './ui/useNow'

const SCREENS = {
  today: Today, calendar: Calendar, tasks: Tasks, reading: Reading, goals: Goals, days: Days, review: Review, settings: Settings,
}
type Over = { kind: 'card'; card: CardRef } | { kind: 'add'; from: Adding; key: number } | { kind: 'search' } | null

export function App() {
  const now = useNow()
  const { page, view } = usePage()
  const phone = usePhone()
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
    // "Add" on the installed app's icon menu opens straight into Add, and a notification into its day.
    const jump = () => {
      const day = /^#today\/(\d{4}-\d{2}-\d{2})$/.exec(location.hash)?.[1]
      if (day) goDay(day)
      if (location.hash !== '#add') return
      history.replaceState(null, '', '#today')
      add({})
    }
    const told = (e: MessageEvent) => {
      if (typeof e.data?.go === 'string') location.hash = e.data.go
    }
    jump()
    window.addEventListener('hashchange', jump)
    navigator.serviceWorker?.addEventListener('message', told)
    return () => {
      window.removeEventListener('hashchange', jump)
      navigator.serviceWorker?.removeEventListener('message', told)
    }
  }, [add, goDay])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      const command = e.ctrlKey || e.metaKey
      if (command && key === 'k' && !phone) {
        e.preventDefault()
        return search()
      }
      if ((e.target as HTMLElement).matches?.('input:not([type=radio], [type=checkbox]), select, textarea, [contenteditable] *, [contenteditable]')) return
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
  }, [undoLast, search, add, goDay, page, date, now.date, phone])

  const card = over?.kind === 'card' ? over.card : null
  const value = useMemo<AppValue>(
    () => ({ phone, now, date, goDay, run, undoLast, canUndo, say, card, open, add, search, draft, setDraft }),
    [phone, now, date, goDay, run, undoLast, canUndo, say, card, open, add, search, draft],
  )
  const Screen = SCREENS[page]
  return (
    <AppContext.Provider value={value}>
      <Shell page={page} />
      <div className="screen" data-phone={phone ? '' : undefined}><Screen view={view} /></div>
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
