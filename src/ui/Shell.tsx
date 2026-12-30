import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { type Page, useApp, usePage } from './app'
import { Icon, type IconName } from './Icon'

const NAV: [Page, string, IconName][] = [
  ['today', 'Today', 'today'], ['calendar', 'Calendar', 'calendar'], ['tasks', 'Tasks', 'tasks'], ['reading', 'Reading', 'book'],
  ['goals', 'Goals', 'goals'], ['days', 'Day types', 'days'], ['review', 'Review', 'review'],
]
const mac = /Mac/.test(navigator.platform)

/** A sidebar on a computer, or a bar along the bottom of a narrow window. A phone has only Add. */
export function Shell({ page }: { page: Page }) {
  const { add, search, date, phone } = useApp()
  const addHere = () => add(page === 'today' ? { date } : {})
  if (phone)
    return page === 'today'
      ? <button type="button" className="float-add" aria-label="Add" onClick={addHere}><Icon name="add" /></button>
      : null
  const link = ([id, name, icon]: (typeof NAV)[number]) => (
    <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}><Icon name={icon} /><span>{name}</span></a>
  )
  return (
    <nav className="shell" aria-label="Screens">
      <a className="brand" href="#today">Fasti</a>
      <button type="button" className="add" aria-label="Add" title="Add (N)" onClick={addHere}>
        <Icon name="add" /><span>Add</span><kbd>N</kbd>
      </button>
      <button type="button" className="wide-only" title={`Search (${mac ? '⌘' : 'Ctrl '}K)`} onClick={search}>
        <Icon name="search" /><span>Search</span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <div className="places">{NAV.slice(0, 4).map(link)}</div>
      <div className="places">{NAV.slice(4).map(link)}</div>
      <a className="last" href="#settings" aria-current={page === 'settings' ? 'page' : undefined}>
        <Icon name="settings" /><span>Settings</span>
      </a>
    </nav>
  )
}

/** The top of every screen: its title, its own controls, then what works everywhere. */
export function Bar(p: { title: ReactNode; children?: ReactNode; below?: ReactNode }) {
  const { undoLast, canUndo, phone } = useApp()
  const { page } = usePage()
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
        {phone && (page === 'today'
          ? <a className="icon-button" href="#settings" aria-label="Settings"><Icon name="settings" /></a>
          : <a className="icon-button" href="#today" aria-label="Back to the day"><Icon name="close" /></a>)}
      </div>
      {p.children}
      {p.below}
    </header>
  )
}
