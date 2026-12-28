import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { addBlock, blocksOn, changeBlock, deleteBlock } from '../data/blocks'
import type { Block } from '../data/db'
import { DEFAULT_HOURS, getHours, setHours } from '../data/settings'
import { type Range, type Slot, visibleRange } from '../domain/layout'
import { addDays, DAY_END, DAY_START, formatDate, formatTime } from '../domain/time'
import { type Draft, EditBlock, NewBlock } from './Editor'
import { Timeline } from './Timeline'
import type { DragMode } from './useBlockDrag'
import { useNow } from './useNow'
import { useUndo } from './useUndo'

const DEFAULT_LENGTH = 60
type Panel = { kind: 'new'; draft: Draft } | { kind: 'edit'; id: string } | { kind: 'hours' } | null

function useWide() {
  const query = '(min-width: 900px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

const hourList = (from: number, to: number) =>
  Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60)

export function Hodie() {
  const now = useNow()
  // null means "today", so the screen follows the day as it turns at 5am.
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? now.date
  const isToday = date === now.date
  const [panel, setPanel] = useState<Panel>(null)
  const pxPerMin = useWide() ? 16 / 15 : 20 / 15

  const goTo = useCallback((d: string) => {
    setPanel(null)
    setChosen(d === now.date ? null : d)
  }, [now.date])
  const showUndone = useCallback((d: string) => {
    if (d !== date) goTo(d)
  }, [date, goTo])
  const { run, undoLast, count, notice } = useUndo(showUndone)

  const loaded = useLiveQuery(async () => ({ date, blocks: await blocksOn(date) }), [date])
  const blocks = loaded?.date === date ? loaded.blocks : null
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const range = visibleRange(hours, blocks ?? [], isToday ? now.minute : null)
  const ready = blocks !== null

  // Open on the present: today starts with the now line a third of the way down.
  useLayoutEffect(() => {
    if (!ready) return
    const y = isToday ? (now.minute - range.from) * pxPerMin - window.innerHeight / 3 : 0
    window.scrollTo(0, Math.max(0, y))
    // Only when a different day appears, not as the clock moves.
  }, [date, ready])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanel(null)
      const typing = (e.target as HTMLElement).matches?.('input:not([type=radio]), select, textarea')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        void undoLast()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoLast])

  const pick = (startMin: number, gap: Range) => {
    if (panel) return setPanel(null)
    const lengthMin = Math.min(DEFAULT_LENGTH, gap.to - startMin)
    setPanel({ kind: 'new', draft: { startMin, lengthMin, label: '', ink: false } })
  }
  const add = async (draft: Draft) => {
    const saved = await run(
      addBlock({ ...draft, label: draft.label.trim(), date, activityId: null, done: false }),
    )
    if (saved) setPanel(null)
    // Ask the browser not to clear these blocks when the device runs low on space.
    void navigator.storage?.persist?.()
  }
  const drop = (block: Block, slot: Slot, mode: DragMode) =>
    run(changeBlock(block.id, slot, mode === 'move' ? 'Moved' : 'Resized'))
  const toggleDone = (b: Block) =>
    void run(changeBlock(b.id, { done: !b.done }, b.done ? 'Reopened' : 'Finished'))

  const editing = panel?.kind === 'edit' ? blocks?.find((b) => b.id === panel.id) : undefined
  const others = (blocks ?? []).filter((b) => b.id !== editing?.id)

  return (
    <>
      <header className="bar">
        <h1>{formatDate(date)}</h1>
        <nav aria-label="Day">
          <button type="button" aria-label="Previous day" onClick={() => goTo(addDays(date, -1))}>
            ‹
          </button>
          <button type="button" disabled={isToday} onClick={() => goTo(now.date)}>
            Today
          </button>
          <button type="button" aria-label="Next day" onClick={() => goTo(addDays(date, 1))}>
            ›
          </button>
          <button type="button" onClick={() => setPanel({ kind: 'hours' })}>
            Hours
          </button>
          <button type="button" disabled={!count} onClick={() => void undoLast()}>
            Undo
          </button>
        </nav>
      </header>
      <main data-panel={panel ? '' : undefined}>
        {blocks && (
          <Timeline
            key={date}
            blocks={blocks}
            range={range}
            pxPerMin={pxPerMin}
            now={isToday ? now.minute : null}
            past={date < now.date}
            selectedId={editing?.id ?? null}
            draft={panel?.kind === 'new' ? panel.draft : null}
            onOpen={(id) => setPanel({ kind: 'edit', id })}
            onPick={pick}
            onToggleDone={toggleDone}
            onDrop={drop}
          />
        )}
        <aside>
          {panel?.kind === 'new' && (
            <NewBlock
              draft={panel.draft}
              others={others}
              onChange={(draft) => setPanel({ kind: 'new', draft })}
              onAdd={() => void add(panel.draft)}
              onClose={() => setPanel(null)}
            />
          )}
          {editing && (
            <EditBlock
              key={editing.id}
              block={editing}
              others={others}
              onChange={(change, verb) => void run(changeBlock(editing.id, change, verb))}
              onDelete={() => {
                setPanel(null)
                void run(deleteBlock(editing.id))
              }}
              onClose={() => setPanel(null)}
            />
          )}
          {panel?.kind === 'hours' && (
            <section className="panel" aria-label="Hours shown">
              <div className="panel-head">
                <h2>Hours shown</h2>
                <button type="button" onClick={() => setPanel(null)}>
                  Close
                </button>
              </div>
              <div className="pair">
                <label>
                  From
                  <select
                    value={hours.from}
                    onChange={(e) => void setHours({ ...hours, from: Number(e.target.value) })}
                  >
                    {hourList(DAY_START, hours.to - 60).map((m) => (
                      <option key={m} value={m}>{formatTime(m)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  To
                  <select
                    value={hours.to}
                    onChange={(e) => void setHours({ ...hours, to: Number(e.target.value) })}
                  >
                    {hourList(hours.from + 60, DAY_END).map((m) => (
                      <option key={m} value={m}>{formatTime(m)}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p>Blocks outside these hours still show.</p>
            </section>
          )}
        </aside>
      </main>
      <p className="notice" role="status">{notice}</p>
    </>
  )
}
