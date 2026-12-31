import { type MouseEvent, type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { endOf, gaps, type Range, type Slot } from '../../shared/layout'
import type { Block, Part } from '../../shared/records'
import { formatDate, formatLength, formatTime, SNAP } from '../../shared/time'
import { justDismissed, WIDE } from '../ui/Panel'
import { Tick } from '../cards/ActivityCard'
import type { Draft } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Inside, showsInside } from './Inside'
import type { Column, useBlockDrag } from './useBlockDrag'

interface Props {
  timeline: RefObject<HTMLDivElement | null>
  dragging: ReturnType<typeof useBlockDrag>
  columns: Column[]
  range: Range
  pxPerMin: number
  now: { date: string; minute: number }
  selectedId: string | null
  draft: Draft | null
  onOpen: (block: Block) => void
  onPick: (date: string, slot: Slot, gap: Range) => void
  /** Left out where blocks are only planned, not done. */
  onToggleDone?: (block: Block) => void
  /** What is inside a group, put in another order or given other shares of its time. */
  onParts?: (block: Block, parts: Part[]) => void
  onTickPart?: (block: Block, part: Part) => void
}

const minuteNow = (now: Props['now']) => Math.ceil(now.minute / SNAP) * SNAP

/** One day or several, side by side, against the same hours. */
export function Timeline(p: Props) {
  const { columns, range, pxPerMin } = p
  const hours: number[] = []
  for (let m = range.from; m <= range.to; m += 60) hours.push(m)

  // Keep the block being edited, or the new one, clear of the phone's editor sheet.
  const chosen = columns.flatMap((c) => c.blocks).find((b) => b.id === p.selectedId)
  const focus = p.draft?.startMin ?? chosen?.startMin
  const focusKey = p.draft ? 'draft' : p.selectedId
  useLayoutEffect(() => {
    if (focus === undefined || !window.matchMedia(WIDE).matches) return
    const y = p.timeline.current!.getBoundingClientRect().top + (focus - range.from) * pxPerMin
    // At once, not gliding: a scroll still running would cancel a drag begun straight after.
    const top = (document.querySelector('.bar')?.clientHeight ?? 0) + 24
    if (y < top || y > window.innerHeight * 0.4) window.scrollBy(0, y - top)
    // Only when the editor opens, not each time the block moves.
  }, [focusKey])

  return (
    <div
      ref={p.timeline}
      className="timeline"
      data-many={columns.length > 1 ? '' : undefined}
      data-dragging={p.dragging.drag ? '' : undefined}
      style={{ height: (range.to - range.from) * pxPerMin }}
    >
      {hours.map((m) => (
        <div key={m} className="hour" style={{ top: (m - range.from) * pxPerMin }}>
          <span>{formatTime(m)}</span>
        </div>
      ))}
      <div className="lanes">
        {columns.map((c) => <Lane key={c.date} {...p} column={c} />)}
      </div>
    </div>
  )
}

function Lane(p: Props & { column: Column }) {
  const { range, pxPerMin } = p
  const { date, blocks } = p.column
  const ref = useRef<HTMLDivElement>(null)
  const { drag, begin, suppressClick } = p.dragging
  const now = date === p.now.date ? p.now.minute : null
  const past = date < p.now.date
  const many = p.columns.length > 1
  const on = many ? `, ${formatDate(date)}` : ''

  const [drawn, setDrawn] = useState<Slot | null>(null)
  const drew = useRef(false)

  const place = (s: Slot) => ({
    top: (s.startMin - range.from) * pxPerMin + 1,
    height: s.lengthMin * pxPerMin - 2,
  })
  const landing = drag?.mode === 'move'
    ? (drag.date === date ? drag.landing : null)
    : (drawn ?? (p.draft?.date === date ? p.draft : null))

  // Open time is split at now, so its label says what is actually left.
  const open = gaps(blocks, range).flatMap((gap) => {
    const cut = now === null ? 0 : minuteNow(p.now)
    return cut > gap.from && cut < gap.to
      ? [{ from: gap.from, to: cut, gap, spent: true }, { from: cut, to: gap.to, gap }]
      : [{ ...gap, gap }]
  })

  /** With a mouse, dragging across open time draws the block to add. A press alone gives 15 minutes. */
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
        p.onPick(date, drawnSlot, gap)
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
    p.onPick(date, { startMin, lengthMin: SNAP }, gap)
  }

  return (
    <div ref={ref} className="lane" data-today={now !== null ? '' : undefined}>
        {open.map((o) => {
          const length = o.to - o.from
          const gone = past || (now !== null && o.to <= minuteNow(p.now))
          return (
            <button
              key={o.from}
              type="button"
              className="open"
              data-gone={gone ? '' : undefined}
              style={place({ startMin: o.from, lengthMin: length })}
              onPointerDown={(e) => draw(e, o.gap)}
              onClick={(e) => pick(e, o, o.gap)}
              aria-label={`Open ${formatTime(o.from)} to ${formatTime(o.to)}${on}. Add a block`}
            >
              {!('spent' in o) && !many && (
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
          const giving = drag?.date === date ? drag.moved.find((m) => m.id === b.id) : undefined
          const slot = dragged?.shown ?? giving ?? b
          const told = dragged?.landing ?? slot
          const faded = !b.done && (past || (now !== null && endOf(b) <= now))
          const inside = !many && !!p.onParts && showsInside(b.parts, slot.lengthMin, pxPerMin)
          const size = slot.lengthMin <= 15 ? 'tiny' : slot.lengthMin < 45 ? 'short' : 'full'
          return (
            <div
              key={b.id}
              className="block"
              data-size={size}
              data-group={inside ? '' : undefined}
              data-done={b.done ? '' : undefined}
              data-faded={faded ? '' : undefined}
              data-selected={p.selectedId === b.id ? '' : undefined}
              data-lifted={dragged ? '' : undefined}
              style={{ ...place(slot), transform: dragged?.across ? `translateX(${dragged.across}px)` : undefined }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <button
                type="button"
                className="body"
                onPointerDown={(e) => begin(e, b, 'move')}
                onClick={() => !suppressClick.current && p.onOpen(b)}
                aria-label={`${b.label}, ${formatTime(b.startMin)} to ${formatTime(endOf(b))}${on}${(b.remind ?? -1) >= 0 ? ', reminder on' : ''}${b.parts ? `, with ${b.parts.map((x) => x.label).join(', ')}` : ''}. Open`}
                title={b.parts && !inside ? b.parts.map((x) => x.label).join(', ') : undefined}
              >
                <span className="label">{b.label}</span>
                <span className="when">
                  {dragged?.noRoom
                    ? 'No room'
                    : `${formatTime(told.startMin)} · ${formatLength(told.lengthMin)}`}
                  {(b.remind ?? -1) >= 0 && <Icon name="bell" />}
                </span>
              </button>
              {inside && (
                <Inside
                  block={b} lengthMin={slot.lengthMin} pxPerMin={(slot.lengthMin * pxPerMin - 4) / slot.lengthMin}
                  onOpen={() => p.onOpen(b)} onParts={(parts) => p.onParts!(b, parts)}
                  onTick={p.onTickPart && ((x) => p.onTickPart!(b, x))}
                />
              )}
              {p.onToggleDone && <Tick label={b.label} done={b.done} onToggle={() => p.onToggleDone!(b)} />}
              <div className="handle start" onPointerDown={(e) => begin(e, b, 'start')} />
              <div className="handle end" onPointerDown={(e) => begin(e, b, 'end')} />
            </div>
          )
        })}
      {now !== null && now >= range.from && now <= range.to && (
        <div className="now" style={{ top: (now - range.from) * pxPerMin }}>
          <span>now</span>
        </div>
      )}
    </div>
  )
}
