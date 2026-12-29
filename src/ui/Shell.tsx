import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { type Page, useApp, useRows, useTabs } from './app'
import { Icon, type IconName } from './Icon'

const NAV: [Page, string, IconName][] = [
  ['today', 'Today', 'today'], ['calendar', 'Calendar', 'calendar'],
  ['tasks', 'Tasks', 'tasks'], ['goals', 'Goals', 'goals'],
]
const mac = /Mac/.test(navigator.platform)

/** A sidebar on a computer and a bar within thumb's reach on a phone. */
export function Shell({ page, view }: { page: Page; view: string }) {
  const { add, search, date } = useApp()
  const tabs = useTabs() ?? []
  const live = (useRows('activities') ?? []).filter((a) => a.doneAt === null)
  const link = ([id, name, icon]: (typeof NAV)[number]) => (
    <a key={id} href={`#${id}`} aria-current={page === id && !(id === 'tasks' && view) ? 'page' : undefined}>
      <Icon name={icon} /><span>{name}</span>
    </a>
  )
  return (
    <nav className="shell" aria-label="Screens">
      <a className="brand" href="#today">Fasti</a>
      <button type="button" className="add" aria-label="Add" title="Add (N)" onClick={() => add(page === 'today' ? { date } : {})}>
        <Icon name="add" /><span>Add</span><kbd>N</kbd>
      </button>
      <button type="button" className="wide-only" title={`Search (${mac ? '⌘' : 'Ctrl '}K)`} onClick={search}>
        <Icon name="search" /><span>Search</span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <div className="places">{NAV.map(link)}</div>
      <div className="lists wide-only" role="group" aria-label="Lists">
        {tabs.map((t) => {
          const count = live.filter((a) => a.tabId === t.id).length
          return (
            <a key={t.id} href={`#tasks/${encodeURIComponent(t.id)}`} aria-current={page === 'tasks' && view === t.id ? 'page' : undefined}>
              <span>{t.name}</span>{count > 0 && <small>{count}</small>}
            </a>
          )
        })}
      </div>
      <a className="last wide-only" href="#settings" aria-current={page === 'settings' ? 'page' : undefined}>
        <Icon name="settings" /><span>Settings</span>
      </a>
    </nav>
  )
}

/** The top of every screen: its title, its own controls, then what works everywhere. */
export function Bar(p: { title: ReactNode; children?: ReactNode; below?: ReactNode }) {
  const { undoLast, canUndo, search } = useApp()
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    // What sticks or scrolls below the bar needs to know how tall it is.
    const measure = () => document.documentElement.style.setProperty('--bar', `${bar.current!.offsetHeight}px`)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(bar.current!)
    return () => watch.disconnect()
  }, [])
  return (
    <header ref={bar} className="bar">
      <h1>{p.title}</h1>
      <div className="everywhere">
        <button type="button" className="icon-button" aria-label="Undo last change" title="Undo" disabled={!canUndo} onClick={() => void undoLast()}><Icon name="undo" /></button>
        <button type="button" className="icon-button phone-only" aria-label="Search" onClick={search}><Icon name="search" /></button>
        <a className="icon-button phone-only" href="#settings" aria-label="Settings"><Icon name="settings" /></a>
      </div>
      {p.children}
      {p.below}
    </header>
  )
}
