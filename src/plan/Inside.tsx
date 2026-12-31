import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { fit, reorder, shift } from '../../shared/groups'
import type { Block, Part } from '../../shared/records'
import { formatLength } from '../../shared/time'
import { Tick } from '../cards/ActivityCard'

const HOLD_MS = 350
const SLOP = 5
/** Below this a task's name cannot be read, so the block only says how many it holds. */
const READABLE = 14
export const showsInside = (parts: Part[] | undefined, lengthMin: number, pxPerMin: number) =>
  !!parts?.length && Math.min(...fit(parts, lengthMin).map((p) => p.min)) * pxPerMin >= READABLE

/**
 * What is inside a group, one above another. Drag one to change the order, or the line between two
 * to give one more time. The block itself keeps its length.
 */
export function Inside(p: {
  block: Block
  /** The length drawn, which differs from the block's while an edge is pulled. */
  lengthMin: number
  pxPerMin: number
  onOpen: () => void
  onParts: (parts: Part[]) => void
  onTick?: (part: Part) => void
}) {
  const [draft, setDraft] = useState<Part[] | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const dragged = useRef(false)
  const stop = useRef<(() => void) | null>(null)
  const saved = JSON.stringify(p.block.parts)
  // What was dropped stays drawn until the saved block arrives.
  useEffect(() => setDraft(null), [saved])
  useEffect(() => () => stop.current?.(), [])
  const parts = fit(draft ?? p.block.parts!, p.lengthMin)

  /** Follows a pointer from here on. `at` gives the parts for how far it has moved, in minutes. */
  const follow = (e: PointerEvent<HTMLElement>, id: string, line: boolean, at: (y: number, by: number) => Part[]) => {
    if (e.button !== 0 || !e.isPrimary || stop.current) return
    e.stopPropagation()
    const { pointerId, clientY: y0 } = e
    const touch = e.pointerType === 'touch'
    let lifted = false
    let now: Part[] | null = null
    dragged.current = false
    const lift = () => {
      lifted = dragged.current = true
      if (touch) navigator.vibrate?.(12)
      setHeld(id)
    }
    // As with a block, a finger holds first, so that a swipe still scrolls.
    const timer = touch && !line ? window.setTimeout(lift, HOLD_MS) : 0
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      const far = Math.abs(ev.clientY - y0) > SLOP
      if (!lifted) {
        if (!far) return
        if (touch && !line) return stop.current?.()
        lift()
      }
      now = at(ev.clientY, (ev.clientY - y0) / p.pxPerMin)
      setDraft(now)
    }
    const end = (keep: boolean) => {
      stop.current?.()
      if (keep && now && JSON.stringify(now) !== JSON.stringify(parts)) p.onParts(now)
      else setDraft(null)
    }
    const up = (ev: globalThis.PointerEvent) => ev.pointerId === pointerId && end(true)
    const cancel = (ev: globalThis.PointerEvent) => ev.pointerId === pointerId && end(false)
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape' || !lifted) return
      ev.stopPropagation()
      end(false)
    }
    const holdScroll = (ev: TouchEvent) => { if ((lifted || line) && ev.cancelable) ev.preventDefault() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    window.addEventListener('touchmove', holdScroll, { passive: false })
    stop.current = () => {
      clearTimeout(timer)
      setHeld(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('touchmove', holdScroll)
      stop.current = null
    }
  }
  /** The place whose stretch of time the pointer is over, with the dragged one left out. */
  const placeAt = (from: number, y: number) => {
    let minute = (y - list.current!.getBoundingClientRect().top) / p.pxPerMin
    const others = parts.filter((_, i) => i !== from)
    let to = 0
    for (const o of others) {
      if (minute < o.min / 2 + (to >= from ? parts[from].min : 0)) break
      minute -= o.min
      to++
    }
    return to
  }
  const arrows = (e: KeyboardEvent, i: number) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!by || !parts[i + by]) return
    e.preventDefault()
    p.onParts(reorder(parts, i, i + by))
  }
  return (
    <ul ref={list} className="inside" aria-label={`Inside ${p.block.label}`}>
      {parts.map((x, i) => (
        <li key={x.id} style={{ height: x.min * p.pxPerMin }} data-done={x.done ? '' : undefined} data-held={held === x.id ? '' : undefined} data-small={x.min * p.pxPerMin < 19 ? '' : undefined}>
          {p.onTick && <Tick label={x.label} done={x.done} onToggle={() => p.onTick!(x)} />}
          <button
            type="button" className="part" aria-label={`${x.label}, ${formatLength(Math.round(x.min))}, in ${p.block.label}`}
            onPointerDown={(e) => follow(e, x.id, false, (y) => reorder(parts, i, placeAt(i, y)))}
            onClick={(e) => (e.detail === 0 || !dragged.current) && p.onOpen()} onKeyDown={(e) => arrows(e, i)} onContextMenu={(e) => e.preventDefault()}
          ><span>{x.label}</span><small>{formatLength(Math.round(x.min))}</small></button>
          {i < parts.length - 1 && <div className="divider" onPointerDown={(e) => follow(e, x.id, true, (_, by) => shift(parts, i, by))} />}
        </li>
      ))}
    </ul>
  )
}
