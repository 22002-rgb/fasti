import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef, useState } from 'react'
import type { Block } from '../data/db'
import { nearestFit, type Range, resize, type Slot } from '../domain/layout'

const HOLD_MS = 350
const MOUSE_SLOP = 4
const TOUCH_SLOP = 10
const SCROLL_ZONE = 70

export type DragMode = 'move' | 'start' | 'end'

export interface Drag {
  id: string
  mode: DragMode
  /** Where the block is drawn: under the pointer while held, or at its landing place. */
  shown: Slot
  /** Where it will land, or null when there is no room. */
  landing: Slot | null
  noRoom: boolean
}

interface Options {
  timeline: RefObject<HTMLElement | null>
  blocks: Block[]
  range: Range
  pxPerMin: number
  onDrop: (block: Block, slot: Slot, mode: DragMode) => Promise<boolean>
}

export function useBlockDrag(options: Options) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const latest = useRef(options)
  latest.current = options
  const stop = useRef<(() => void) | null>(null)
  const suppressClick = useRef(false)

  // After a drop, the block stays drawn at its landing place until the saved data arrives.
  const settling = useRef(false)
  useEffect(() => {
    if (settling.current) {
      settling.current = false
      setDrag(null)
    }
  }, [options.blocks])
  useEffect(() => () => stop.current?.(), [])

  function begin(e: ReactPointerEvent<HTMLElement>, block: Block, mode: DragMode) {
    if (e.button !== 0 || !e.isPrimary || stop.current || settling.current) return
    e.stopPropagation()
    const { pointerId, clientX: x0, clientY: y0 } = e
    const touch = e.pointerType === 'touch'
    // The range can stretch as the clock moves, so it is fixed for the length of the drag.
    const { range, pxPerMin, blocks } = latest.current
    const others = blocks.filter((b) => b.id !== block.id)
    const minuteAt = (y: number) =>
      range.from + (y - latest.current.timeline.current!.getBoundingClientRect().top) / pxPerMin
    const edgeStart = mode === 'end' ? block.startMin + block.lengthMin : block.startMin
    const grab = minuteAt(y0) - edgeStart
    let y = y0
    let lifted = false
    let current: Drag | null = null
    let frame = 0

    const update = () => {
      const wanted = minuteAt(y) - grab
      if (mode === 'move') {
        const start = nearestFit(others, wanted, block.lengthMin, range)
        const free = Math.min(Math.max(wanted, range.from), range.to - block.lengthMin)
        current = {
          id: block.id,
          mode,
          shown: { startMin: free, lengthMin: block.lengthMin },
          landing: start === null ? null : { startMin: start, lengthMin: block.lengthMin },
          noRoom: start === null,
        }
      } else {
        const slot = resize(others, block, mode, wanted, range)
        current = { id: block.id, mode, shown: slot, landing: slot, noRoom: false }
      }
      setDrag(current)
    }

    const loop = () => {
      const top = SCROLL_ZONE + 40
      const bottom = window.innerHeight - SCROLL_ZONE
      const speed = y < top ? (y - top) / 6 : y > bottom ? (y - bottom) / 6 : 0
      if (speed) {
        window.scrollBy(0, speed)
        update()
      }
      frame = requestAnimationFrame(loop)
    }

    const lift = () => {
      lifted = true
      suppressClick.current = true
      if (touch) navigator.vibrate?.(12)
      update()
      frame = requestAnimationFrame(loop)
    }

    // Handles lift at once. A block itself waits for a short hold, so a swipe still scrolls.
    const timer = touch && mode === 'move' ? window.setTimeout(lift, HOLD_MS) : 0

    const finish = async (keep: boolean) => {
      stop.current?.()
      setTimeout(() => (suppressClick.current = false))
      if (!lifted) return
      const slot = keep ? current?.landing : null
      if (!slot || (slot.startMin === block.startMin && slot.lengthMin === block.lengthMin)) {
        setDrag(null)
        return
      }
      settling.current = true
      setDrag({ id: block.id, mode, shown: slot, landing: null, noRoom: false })
      if (!(await latest.current.onDrop(block, slot, mode))) {
        settling.current = false
        setDrag(null)
      }
    }

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      y = ev.clientY
      if (lifted) return update()
      const far = Math.hypot(ev.clientX - x0, y - y0)
      if (touch && mode === 'move') {
        if (far > TOUCH_SLOP) stop.current?.()
      } else if (far > MOUSE_SLOP) lift()
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) void finish(true)
    }
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) void finish(false)
    }
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && lifted) {
        ev.stopPropagation()
        void finish(false)
      }
    }
    const holdScroll = (ev: TouchEvent) => {
      if ((lifted || mode !== 'move') && ev.cancelable) ev.preventDefault()
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    window.addEventListener('touchmove', holdScroll, { passive: false })
    stop.current = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('touchmove', holdScroll)
      stop.current = null
    }
  }

  return { drag, begin, suppressClick }
}
