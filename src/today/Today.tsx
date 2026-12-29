import { useLiveQuery } from 'dexie-react-hooks'
import { type PointerEvent, useLayoutEffect, useRef, useState } from 'react'
import { todoGroups } from '../../shared/activities'
import { endOf, type Slot, visibleRange } from '../../shared/layout'
import type { Block } from '../../shared/records'
import { addDays, formatDate, formatTime, weekday } from '../../shared/time'
import { useBlockActions } from '../cards/BlockCard'
import { addBlock, blockFrom } from '../data/blocks'
import { DEFAULT_HOURS, getHours } from '../data/prefs'
import { dayOn } from '../data/store'
import { useApp, useRows, useTabs, useWide } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DueNow, Habits, useTally } from './Habits'
import { Timeline } from './Timeline'
import { Todo } from './Todo'
import { type DragMode, type Source, useBlockDrag } from './useBlockDrag'

const NONE: Block[] = []

/** What to do now and what follows, in one line. */
function NowNext({ blocks, minute }: { blocks: Block[]; minute: number }) {
  const { open } = useApp()
  const current = blocks.find((b) => b.startMin <= minute && endOf(b) > minute)
  const next = blocks.find((b) => b.startMin > minute)
  if (!current && !next) return null
  const link = (b: Block) => (
    <button type="button" onClick={() => open({ kind: 'block', id: b.id, date: b.date })}>{b.label}</button>
  )
  return (
    <p className="now-next">
      {current ? <span><b>Now</b> {link(current)} until {formatTime(endOf(current))}</span>
        : <span><b>Free</b> until {formatTime(next!.startMin)}</span>}
      {next && <span><b>Next</b> {link(next)} {formatTime(next.startMin)}</span>}
    </p>
  )
}

export function Today() {
  const { now, date, goDay, run, open, card, add, draft } = useApp()
  const isToday = date === now.date
  const [trayUp, setTrayUp] = useState(false)
  const wide = useWide()
  const pxPerMin = wide ? 16 / 15 : 20 / 15
  const { edit, toggleDone } = useBlockActions()
  const tally = useTally(date)

  const loaded = useLiveQuery(async () => ({ date, ...(await dayOn(date)) }), [date])
  const day = loaded?.date === date ? loaded : null
  const blocks = day?.blocks ?? NONE
  const ready = day !== null
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const activities = useRows('activities') ?? []
  const tabs = useTabs() ?? []
  const shownDraft = draft?.date === date ? draft : null
  const range = visibleRange(hours, shownDraft ? [...blocks, shownDraft] : blocks, isToday ? now.minute : null)
  const minute = isToday ? now.minute : 0
  const next = todoGroups(activities, tabs, blocks, date, minute).next.length

  // Open on the present: today starts with the now line a third of the way down.
  const timeline = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ready) return
    const top = timeline.current!.getBoundingClientRect().top + window.scrollY
    const y = isToday ? top + (now.minute - range.from) * pxPerMin - window.innerHeight / 3 : 0
    window.scrollTo(0, Math.max(0, y))
    // Only when a different day appears, not as the clock moves.
  }, [date, ready])

  const drop = async (source: Source, slot: Slot, mode: DragMode) => {
    if (source.startMin === null) {
      const a = activities.find((x) => x.id === source.id)
      return a ? run(addBlock(blockFrom(a, date, slot.startMin, slot.lengthMin))) : false
    }
    const b = blocks.find((x) => x.id === source.id)
    return b ? edit(b, slot, mode === 'move' ? 'Moved' : 'Resized') : false
  }
  const dragging = useBlockDrag({ timeline, blocks, range, pxPerMin, onDrop: drop })
  const ghost = dragging.drag?.ghost

  /** On the phone the list follows a flick up or down as well as a tap. */
  const flick = (e: PointerEvent) => {
    const y0 = e.clientY
    const up = (ev: globalThis.PointerEvent) => {
      if (Math.abs(ev.clientY - y0) > 24) setTrayUp(ev.clientY < y0)
    }
    window.addEventListener('pointerup', up, { once: true })
  }

  return (
    <>
      <Bar
        title={formatDate(date)}
        below={(
          <>
            {isToday && <NowNext blocks={blocks} minute={now.minute} />}
            {!wide && isToday && <DueNow />}
          </>
        )}
      >
        <nav aria-label="Day">
          <button type="button" className="icon-button" aria-label="Previous day" onClick={() => goDay(addDays(date, -1))}><Icon name="back" /></button>
          <button type="button" disabled={isToday} onClick={() => goDay(now.date)}>Today</button>
          <button type="button" className="icon-button" aria-label="Next day" onClick={() => goDay(addDays(date, 1))}><Icon name="next" /></button>
          <button type="button" className="icon-button" aria-label="Day options" title="Day options" onClick={() => open({ kind: 'day', date })}><Icon name="more" /></button>
          {!wide && (
            <button type="button" className="tally" onClick={() => open({ kind: 'habits', date })}>
              Habits{tally.total > 0 && ` ${tally.answered}/${tally.total}`}
            </button>
          )}
        </nav>
      </Bar>
      <main className="day" data-panel={card || shownDraft ? '' : undefined} data-lifting={ghost ? '' : undefined}>
        <div>
          {isToday && weekday(date) === 6 && <p className="line"><a href="#review">Look back on the week</a></p>}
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
              blocks={blocks}
              range={range}
              pxPerMin={pxPerMin}
              now={isToday ? now.minute : null}
              past={date < now.date}
              selectedId={card?.kind === 'block' ? card.id : null}
              draft={shownDraft}
              onOpen={(id) => {
                setTrayUp(false)
                open({ kind: 'block', id, date })
              }}
              onPick={(slot, gap) => {
                setTrayUp(false)
                add({ date, slot, gap })
              }}
              onToggleDone={(b) => void toggleDone(b)}
            />
          )}
        </div>
        <aside>
          {wide && (
            <section aria-label="Habits">
              <h2>Habits</h2>
              {isToday && <DueNow />}
              <Habits date={date} />
            </section>
          )}
          <section className="tray-sheet" aria-label="To do" data-up={trayUp ? '' : undefined}>
            {wide ? <h2>To do</h2> : (
              <button type="button" className="pull" aria-expanded={trayUp} onPointerDown={flick} onClick={() => setTrayUp(!trayUp)}>
                To do{next > 0 && <small>{next} next</small>}
              </button>
            )}
            <Todo blocks={blocks} date={date} minute={minute} dragging={dragging} />
          </section>
        </aside>
      </main>
      {ghost && <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
    </>
  )
}
