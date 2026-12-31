import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { visibleRange } from '../../shared/layout'
import type { Block } from '../../shared/records'
import { useBlockActions } from '../cards/BlockCard'
import { DEFAULT_HOURS, getHours } from '../data/prefs'
import { dayOn } from '../data/store'
import { Timeline } from '../plan/Timeline'
import { useBlockDrag } from '../plan/useBlockDrag'
import { useApp, useRows, useWide } from '../ui/app'
import { Habits } from './Habits'
import { Todo } from './Todo'

const NONE: Block[] = []

/** A day as saved, or null while it loads. */
export function useDay(date: string) {
  const loaded = useLiveQuery(async () => ({ date, ...(await dayOn(date)) }), [date])
  return loaded?.date === date ? loaded : null
}

/** One day to plan: its timeline, with tasks beside it to drag in where there is room. */
export function Planner({ date }: { date: string }) {
  const { now, open, card, add, draft } = useApp()
  const wide = useWide()
  const isToday = date === now.date
  // Tall enough that 15 minutes can be read, and its edges caught.
  const pxPerMin = wide ? 22 / 15 : 24 / 15
  const { drop, toggleDone, setParts, tickPart } = useBlockActions()
  const day = useDay(date)
  const blocks = day?.blocks ?? NONE
  const ready = day !== null
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const activities = useRows('activities') ?? []
  const shownDraft = draft?.date === date ? draft : null
  const range = visibleRange(hours, shownDraft ? [...blocks, shownDraft] : blocks, isToday ? now.minute : null)

  // Open on the present: today starts with the now line a third of the way down.
  const timeline = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ready) return
    const top = timeline.current!.getBoundingClientRect().top + window.scrollY
    const y = isToday ? top + (now.minute - range.from) * pxPerMin - window.innerHeight / 3 : 0
    window.scrollTo(0, Math.max(0, y))
    // Only when a different day appears, not as the clock moves.
  }, [date, ready])

  const columns = useMemo(() => [{ date, blocks }], [date, blocks])
  const dragging = useBlockDrag({
    timeline, columns, range, pxPerMin, onDrop: (s, to, mode, moved) => drop(s, to, mode, moved, blocks, activities),
  })
  const ghost = dragging.drag?.ghost
  return (
    <>
      <main className="day" data-panel={card || shownDraft ? '' : undefined}>
        <div>
          {day && day.clashes.length > 0 && (
            <p className="line" role="alert">
              No room for {day.clashes.map((c) => c.label).join(', ')}: another block is there.
            </p>
          )}
          {ready && (
            <Timeline
              key={date}
              timeline={timeline}
              dragging={dragging}
              columns={columns}
              range={range}
              pxPerMin={pxPerMin}
              now={now}
              selectedId={card?.kind === 'block' ? card.id : null}
              draft={shownDraft}
              onOpen={(b) => open({ kind: 'block', id: b.id, date })}
              onPick={(_, slot, gap) => add({ date, slot, gap })}
              onToggleDone={(b) => void toggleDone(b)}
              onParts={(b, parts) => void setParts(b, parts)}
              onTickPart={(b, part) => void tickPart(b, part)}
            />
          )}
        </div>
        {wide && (
          <aside>
            <Habits date={date} />
            <section aria-label="Tasks">
              <h2>Tasks</h2>
              <Todo blocks={blocks} date={date} minute={isToday ? now.minute : 0} dragging={dragging} />
            </section>
          </aside>
        )}
      </main>
      {ghost && <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
    </>
  )
}
