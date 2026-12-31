import { type ReactNode, useState } from 'react'
import { Icon } from './Icon'

const KEY = 'fasti-open'
/** Which lists were left open or shut on this device. */
const saved = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** A named list that shows its first few, and keeps the rest until its name is pressed. */
export function Fold<T>(p: {
  id: string
  name: string
  items: T[]
  /** How many show while it is shut. */
  few: number
  /** What must not be missed among the rest, such as "1 due". */
  alert?: string
  startOpen?: boolean
  children: (item: T) => ReactNode
}) {
  const [open, setOpen] = useState(() => saved()[p.id] ?? !!p.startOpen)
  const rest = p.items.length - p.few
  const toggle = () => {
    setOpen(!open)
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...saved(), [p.id]: !open }))
    } catch {
      // It still opens, and is only forgotten later.
    }
  }
  const shown = open ? p.items : p.items.slice(0, p.few)
  return (
    <section className="fold" aria-label={p.name}>
      <h3>
        {rest > 0 ? (
          <button type="button" aria-expanded={open} onClick={toggle}>
            <span>{p.name}</span>
            {!open && p.alert && <small data-late="">{p.alert}</small>}
            {!open && <small>{p.few ? `${rest} more` : rest}</small>}
            <Icon name="down" />
          </button>
        ) : <span>{p.name}</span>}
      </h3>
      {shown.length > 0 && <ul>{shown.map(p.children)}</ul>}
    </section>
  )
}
