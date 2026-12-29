import { type MouseEvent, type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { endOf, gaps, type Range, type Slot } from '../../shared/layout'
import type { Block } from '../../shared/records'
import { formatLength, formatTime, SNAP } from '../../shared/time'
import { justDismissed } from '../ui/Panel'
import { Tick } from '../cards/ActivityCard'
import type { useBlockDrag } from './useBlockDrag'

interface Props {
  timeline: RefObject<HTMLDivElement | null>
  dragging: ReturnType<typeof useBlockDrag>
  blocks: Block[]
  range: Range
  pxPerMin: number
  /** Minute of the now line, or null when another day is shown. */
  now: number | null
  past: boolean
  selectedId: string | null
  draft: Slot | null
  onOpen: (id: string) => void
  onPick: (slot: Slot, gap: Range) => void
  onToggleDone: (block: Block) => void
}

export function Timeline(p: Props) {
  const { blocks, range, pxPerMin, now } = p
  const ref = p.timeline
  const { drag, begin, suppressClick } = p.dragging

  const [drawn, setDrawn] = useState<Slot | null>(null)
  const drew = useRef(false)

  const place = (s: Slot) => ({
    top: (s.startMin - range.from) * pxPerMin + 1,
    height: s.lengthMin * pxPerMin - 2,
  })
  const landing = drag?.mode === 'move' ? drag.landing : (drawn ?? p.draft)
  const hours: number[] = []
  for (let m = range.from; m <= range.to; m += 60) hours.push(m)

  // Open time is split at now, so its label says what is actually left.
  const open = gaps(blocks, range).flatMap((gap) => {
    const cut = now === null ? 0 : Math.ceil(now / SNAP) * SNAP
    return cut > gap.from && cut < gap.to
      ? [{ from: gap.from, to: cut, gap, spent: true }, { from: cut, to: gap.to, gap }]
      : [{ ...gap, gap }]
  })


  /** With a mouse, dragging across open time draws the block to add. A press alone gives an hour. */
  const draw = (e: PointerEvent<HTMLElement>, gap: Range) => {
    drew.current = false
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    const minuteAt = (y: number) => range.from + (y - ref.current!.getBoundingClientRect().top) / pxPerMin
    const y0 = e.clientY
    const from = minuteAt(y0)
    let slot: Slot | null = null
    const move = (ev: globalThis.PointerEvent) => {
      if (!slot && Math.abs(ev.clientY - y0) < 6) return
      const to = minuteAt(ev.clientY)
      const start = Math.max(gap.from, Math.floor(Math.min(from, to) / SNAP) * SNAP)
      const end = Math.min(gap.to, Math.ceil(Math.max(from, to) / SNAP) * SNAP)
      slot = { startMin: start, lengthMin: Math.max(SNAP, end - start) }
      setDrawn(slot)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
      setDrawn(null)
    }
    const up = () => {
      stop()
      if (!slot) return
      const drawnSlot = slot
      drew.current = true
      // After the click that ends the drag, which would otherwise close what opens here.
      setTimeout(() => {
        drew.current = false
        p.onPick(drawnSlot, gap)
      })
    }
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
  }

  const pick = (e: MouseEvent<HTMLElement>, part: Range, gap: Range) => {
    if (suppressClick.current || drew.current || justDismissed(e.nativeEvent)) return
    // A keyboard press has no pointer position, so it takes the start of the gap.
    const offset = e.detail === 0 ? 0 : e.clientY - e.currentTarget.getBoundingClientRect().top
    const at = part.from + Math.floor(offset / pxPerMin / SNAP) * SNAP
    const startMin = Math.min(Math.max(at, part.from), part.to - SNAP)
    p.onPick({ startMin, lengthMin: Math.min(60, gap.to - startMin) }, gap)
  }

  // Keep the block being edited, or the new one, clear of the phone's editor sheet.
  const focus = p.draft?.startMin ?? blocks.find((b) => b.id === p.selectedId)?.startMin
  const focusKey = p.draft ? 'draft' : p.selectedId
  useLayoutEffect(() => {
    if (focus === undefined || !window.matchMedia('(max-width: 899px)').matches) return
    const y = ref.current!.getBoundingClientRect().top + (focus - range.from) * pxPerMin
    // At once, not gliding: a scroll still running would cancel a drag begun straight after.
    const top = (document.querySelector('.bar')?.clientHeight ?? 0) + 24
    if (y < top || y > window.innerHeight * 0.4) window.scrollBy(0, y - top)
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
              onPointerDown={(e) => draw(e, o.gap)}
              onClick={(e) => pick(e, o, o.gap)}
              aria-label={`Open ${formatTime(o.from)} to ${formatTime(o.to)}. Add a block`}
            >
              {!('spent' in o) && (
                <span>
                  {formatLength(length)} open
                  {blocks.length === 0 && !gone && ', tap to add'}
                </span>
              )}
            </button>
          )
        })}
        {landing && <div className="landing" style={place(landing)} />}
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
              <Tick label={b.label} done={b.done} onToggle={() => p.onToggleDone(b)} />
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
