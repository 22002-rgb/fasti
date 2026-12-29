import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Range, Slot } from '../../shared/layout'
import type { TableName, Tables } from '../../shared/records'
import { db } from '../data/db'
import { undo, type UndoStep } from '../data/store'
import { syncSoon } from '../data/sync'
import { WIDE } from './Panel'

export const PAGES = ['today', 'calendar', 'tasks', 'goals', 'patterns', 'review', 'settings', 'close'] as const
export type Page = (typeof PAGES)[number]
/** Addresses from before the redesign, which may be bookmarked or in an old notification. */
const OLD: Record<string, Page> = {
  hodie: 'today', annus: 'calendar', expeditiones: 'goals', ordo: 'patterns', census: 'review',
}

/** A phone shows the day and nothing else. Everything wider belongs to the computer. */
const ON_PHONE: Page[] = ['today', 'close', 'settings']
export const PHONE = '(pointer: coarse) and (max-width: 899px)'

/** The page lives in the address, so the back button works. "#tasks/must" is a view in a page. */
export function usePage(): { page: Page; view: string } {
  const read = () => {
    const [name = '', ...view] = location.hash.slice(1).split('/')
    const page = OLD[name] ?? PAGES.find((p) => p === name) ?? 'today'
    if (!ON_PHONE.includes(page) && window.matchMedia(PHONE).matches) return { page: 'today' as Page, view: '' }
    return { page, view: decodeURIComponent(view.join('/')) }
  }
  const [at, setAt] = useState(read)
  useEffect(() => {
    const on = () => {
      setAt(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return at
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setMatches(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return matches
}
export const useWide = () => useMedia(WIDE)
export const usePhone = () => useMedia(PHONE)

/** What can open on top of any screen. */
export type CardRef =
  | { kind: 'block'; id: string; date: string }
  | { kind: 'activity'; id: string }
  | { kind: 'mark'; habitId: string; time: number; date: string }
  | { kind: 'habit'; id: string | null }
  | { kind: 'habits' | 'day'; date: string }
  | { kind: 'lists' }

/** What quick add starts with. A slot opens it beside that time instead of centred. */
export interface Adding {
  text?: string
  date?: string
  slot?: Slot
  gap?: Range
  tabId?: string
  due?: string
  /** Starts as something that repeats every week. */
  repeat?: boolean
}
export interface Draft extends Slot {
  date: string
}

export interface Note {
  message: string
  undo?: boolean
  action?: { label: string; run: () => void }
}

export interface App {
  phone: boolean
  now: { date: string; minute: number }
  /** The day shown on Today. */
  date: string
  goDay: (date: string) => void
  /** Runs a change, remembers how to reverse it, and says so. False if nothing was saved. */
  run: (change: Promise<UndoStep | null>, action?: Note['action']) => Promise<boolean>
  undoLast: () => Promise<void>
  canUndo: boolean
  say: (message: string) => void
  card: CardRef | null
  open: (card: CardRef | null) => void
  add: (from: Adding) => void
  search: () => void
  /** Where quick add would put what is being typed, drawn on the timeline as you type. */
  draft: Draft | null
  setDraft: (d: Draft | null) => void
}
export const AppContext = createContext<App>(null as unknown as App)
export const useApp = () => useContext(AppContext)

export function useChanges(onUndone: (step: UndoStep) => void) {
  const steps = useRef<UndoStep[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [note, setNote] = useState<Note | null>(null)
  const say = useCallback((message: string) => setNote({ message }), [])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 6000)
    return () => clearTimeout(t)
  }, [note])

  const run = useCallback(async (change: Promise<UndoStep | null>, action?: Note['action']) => {
    try {
      const step = await change
      if (!step) return false
      steps.current.push(step)
      setCanUndo(true)
      setNote({ message: step.message, undo: true, action })
      syncSoon()
      return true
    } catch (e) {
      say(e instanceof Error ? e.message : 'That could not be saved.')
      return false
    }
  }, [say])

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
  }, [onUndone, say])

  return { run, undoLast, canUndo, note, setNote, say }
}

/** Runs something now, or as soon as the screen has loaded, so a quick Enter is never lost. */
export function useWhenReady(ready: boolean, work: () => void) {
  const waiting = useRef(false)
  useEffect(() => {
    if (!ready || !waiting.current) return
    waiting.current = false
    work()
  }, [ready])
  return () => {
    if (ready) work()
    else waiting.current = true
  }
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
