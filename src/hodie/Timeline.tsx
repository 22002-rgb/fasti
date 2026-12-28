import { type MouseEvent, useLayoutEffect, useRef } from 'react'
import type { Block } from '../data/db'
import { endOf, gaps, type Range, type Slot } from '../domain/layout'
import { formatLength, formatTime, SNAP } from '../domain/time'
import { type DragMode, useBlockDrag } from './useBlockDrag'

interface Props {
  blocks: Block[]
  range: Range
  pxPerMin: number
  /** Minute of the now line, or null when another day is shown. */
  now: number | null
  past: boolean
  selectedId: string | null
  draft: Slot | null
  onOpen: (id: string) => void
  onPick: (startMin: number, gap: Range) => void
  onToggleDone: (block: Block) => void
  onDrop: (block: Block, slot: Slot, mode: DragMode) => Promise<boolean>
}

export function Timeline(p: Props) {
  const { blocks, range, pxPerMin, now } = p
  const ref = useRef<HTMLDivElement>(null)
  const { drag, begin, suppressClick } = useBlockDrag({
    timeline: ref, blocks, range, pxPerMin, onDrop: p.onDrop,
  })

  const place = (s: Slot) => ({
    top: (s.startMin - range.from) * pxPerMin + 1,
    height: s.lengthMin * pxPerMin - 2,
  })
  const hours: number[] = []
  for (let m = range.from; m <= range.to; m += 60) hours.push(m)

  // Open time is split at now, so its label says what is actually left.
  const open = gaps(blocks, range).flatMap((gap) => {
    const cut = now === null ? 0 : Math.ceil(now / SNAP) * SNAP
    return cut > gap.from && cut < gap.to
      ? [{ from: gap.from, to: cut, gap, spent: true }, { from: cut, to: gap.to, gap }]
      : [{ ...gap, gap }]
  })

  const pick = (e: MouseEvent<HTMLElement>, part: Range, gap: Range) => {
    if (suppressClick.current) return
    // A keyboard press has no pointer position, so it takes the start of the gap.
    const offset = e.detail === 0 ? 0 : e.clientY - e.currentTarget.getBoundingClientRect().top
    const at = part.from + Math.floor(offset / pxPerMin / SNAP) * SNAP
    p.onPick(Math.min(Math.max(at, part.from), part.to - SNAP), gap)
  }

  // Keep the block being edited, or the new one, clear of the phone's editor sheet.
  const focus = p.draft?.startMin ?? blocks.find((b) => b.id === p.selectedId)?.startMin
  const focusKey = p.draft ? 'draft' : p.selectedId
  useLayoutEffect(() => {
    if (focus === undefined || !window.matchMedia('(max-width: 899px)').matches) return
    const y = ref.current!.getBoundingClientRect().top + (focus - range.from) * pxPerMin
    if (y < 90 || y > window.innerHeight * 0.4) window.scrollBy({ top: y - 140, behavior: 'smooth' })
    // Only when the editor opens, not each time the block moves.
  }, [focusKey])

  return (
    <div
      ref={ref}
      className="timeline"
      data-dragging={drag ? '' : undefined}
      style={{ height: (range.to - range.from) * pxPerMin }}
    >
      {hours.map((m) => (
        <div key={m} className="hour" style={{ top: (m - range.from) * pxPerMin }}>
          <span>{formatTime(m)}</span>
        </div>
      ))}
      <div className="lane">
        {open.map((o) => {
          const length = o.to - o.from
          const gone = p.past || (now !== null && o.to <= Math.ceil(now / SNAP) * SNAP)
          return (
            <button
              key={o.from}
              type="button"
              className="open"
              data-gone={gone ? '' : undefined}
              style={place({ startMin: o.from, lengthMin: length })}
              onClick={(e) => pick(e, o, o.gap)}
              aria-label={`Open ${formatTime(o.from)} to ${formatTime(o.to)}. Add a block`}
            >
              {!('spent' in o) && (
                <span>
                  open: {formatLength(length)}
                  {blocks.length === 0 && !gone && ' · tap to add'}
                </span>
              )}
            </button>
          )
        })}
        {(drag?.mode === 'move' ? drag.landing : p.draft) && (
          <div className="landing" style={place((drag?.mode === 'move' ? drag.landing : p.draft)!)} />
        )}
        {blocks.map((b) => {
          const dragged = drag?.id === b.id ? drag : null
          const slot = dragged?.shown ?? b
          const told = dragged?.landing ?? (dragged ? dragged.shown : b)
          const faded = !b.done && (p.past || (now !== null && endOf(b) <= now))
          const size = slot.lengthMin <= 15 ? 'tiny' : slot.lengthMin < 45 ? 'short' : 'full'
          return (
            <div
              key={b.id}
              className="block"
              data-size={size}
              data-ink={b.ink ? '' : undefined}
              data-done={b.done ? '' : undefined}
              data-faded={faded ? '' : undefined}
              data-selected={p.selectedId === b.id ? '' : undefined}
              data-lifted={dragged ? '' : undefined}
              style={place(slot)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <button
                type="button"
                className="body"
                onPointerDown={(e) => begin(e, b, 'move')}
                onClick={() => !suppressClick.current && p.onOpen(b.id)}
                aria-label={`${b.label}, ${formatTime(b.startMin)} to ${formatTime(endOf(b))}. Edit`}
              >
                <span className="label">{b.label}</span>
                <span className="when">
                  {dragged?.noRoom
                    ? 'No room'
                    : `${formatTime(told.startMin)} · ${formatLength(told.lengthMin)}`}
                </span>
              </button>
              <button
                type="button"
                role="checkbox"
                aria-checked={b.done}
                aria-label={`${b.label} done`}
                className="circle"
                onClick={() => p.onToggleDone(b)}
              >
                <i />
              </button>
              <div className="handle start" onPointerDown={(e) => begin(e, b, 'start')} />
              <div className="handle end" onPointerDown={(e) => begin(e, b, 'end')} />
            </div>
          )
        })}
      </div>
      {now !== null && now >= range.from && now <= range.to && (
        <div className="now" style={{ top: (now - range.from) * pxPerMin }}>
          <span>now</span>
        </div>
      )}
    </div>
  )
}
