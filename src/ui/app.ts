import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { TableName, Tables } from '../../shared/records'
import { db } from '../data/db'
import { undo, type UndoStep } from '../data/store'
import { syncSoon } from '../data/sync'

export const PAGES = ['hodie', 'annus', 'expeditiones', 'ordo', 'census', 'settings'] as const
export type Page = (typeof PAGES)[number]

/** The page lives in the address, so the phone's back button works. */
export function usePage(): Page {
  const read = () => PAGES.find((p) => `#${p}` === location.hash) ?? 'hodie'
  const [page, setPage] = useState<Page>(read)
  useEffect(() => {
    const on = () => {
      setPage(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return page
}

export interface App {
  now: { date: string; minute: number }
  /** The day shown on Hodie. */
  date: string
  goDay: (date: string) => void
  /** Runs a change, remembers how to reverse it, and says so. False if nothing was saved. */
  run: (change: Promise<UndoStep | null>) => Promise<boolean>
  undoLast: () => Promise<void>
  canUndo: boolean
  say: (message: string) => void
}
export const AppContext = createContext<App>(null as unknown as App)
export const useApp = () => useContext(AppContext)

export function useChanges(onUndone: (step: UndoStep) => void) {
  const steps = useRef<UndoStep[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [notice, say] = useState<string | null>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => say(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  const run = useCallback(async (change: Promise<UndoStep | null>) => {
    try {
      const step = await change
      if (!step) return false
      steps.current.push(step)
      setCanUndo(true)
      say(step.message)
      syncSoon()
      return true
    } catch (e) {
      say(e instanceof Error ? e.message : 'That could not be saved.')
      return false
    }
  }, [])

  const undoLast = useCallback(async () => {
    const step = steps.current.pop()
    if (!step) return
    setCanUndo(steps.current.length > 0)
    try {
      await undo(step)
      say(`Undone: ${step.message}`)
      onUndone(step)
      syncSoon()
    } catch (e) {
      say(`Could not undo. ${e instanceof Error ? e.message : ''}`)
    }
  }, [onUndone])

  return { run, undoLast, canUndo, notice, say }
}

/** Live records of one kind, without deleted ones. Undefined until first loaded. */
export function useRows<K extends TableName>(table: K): Tables[K][] | undefined {
  return useLiveQuery(
    async () =>
      ((await db[table].toArray()) as unknown as Tables[K][]).filter((r) => r.deletedAt === null),
    [table],
  )
}
export const useTabs = () => useRows('tabs')?.sort((a, b) => a.order - b.order)
