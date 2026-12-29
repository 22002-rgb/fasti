import { useCallback, useEffect, useMemo, useState } from 'react'
import type { UndoStep } from './data/store'
import { startSync } from './data/sync'
import { Hodie } from './hodie/Hodie'
import { Annus } from './pages/Annus'
import { Census } from './pages/Census'
import { Expeditiones } from './pages/Expeditiones'
import { Ordo } from './pages/Ordo'
import { Settings } from './pages/Settings'
import { type App as AppValue, AppContext, useChanges, usePage } from './ui/app'
import { startUpdates } from './ui/update'
import { useNow } from './ui/useNow'

const SCREENS = {
  hodie: Hodie, annus: Annus, expeditiones: Expeditiones, ordo: Ordo, census: Census, settings: Settings,
}
const NAV = [['hodie', 'Hodie'], ['annus', 'Annus'], ['expeditiones', 'Expeditiones'], ['settings', 'Settings']] as const

export function App() {
  const now = useNow()
  const page = usePage()
  // null means "today", so the screen follows the day as it turns at 5am.
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? now.date
  const goDay = useCallback((d: string) => {
    setChosen(d === now.date ? null : d)
    location.hash = 'hodie'
  }, [now.date])
  const showUndone = useCallback((step: UndoStep) => {
    if (step.date && step.date !== date && page === 'hodie') goDay(step.date)
  }, [date, page, goDay])
  const { run, undoLast, canUndo, notice, say } = useChanges(showUndone)

  useEffect(startSync, [])
  useEffect(startUpdates, [])
  useEffect(() => {
    // Ask the browser not to clear Fasti when the device runs low on space.
    if (canUndo) void navigator.storage?.persist?.()
  }, [canUndo])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches?.('input:not([type=radio], [type=checkbox]), select, textarea')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        void undoLast()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoLast])

  const value = useMemo<AppValue>(
    () => ({ now, date, goDay, run, undoLast, canUndo, say }),
    [now, date, goDay, run, undoLast, canUndo, say],
  )
  const Screen = SCREENS[page]
  return (
    <AppContext.Provider value={value}>
      <nav className="screens" aria-label="Screens">
        {NAV.map(([id, name]) => (
          <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{name}</a>
        ))}
        <button type="button" disabled={!canUndo} onClick={() => void undoLast()}>Undo</button>
      </nav>
      <Screen />
      <p className="notice" role="status">{notice}</p>
    </AppContext.Provider>
  )
}
