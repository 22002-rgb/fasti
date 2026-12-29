import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { type Moved, nearestFit, type Range, type Slot, stretch } from '../../shared/layout'
import type { Block } from '../../shared/records'

const HOLD_MS = 350
const MOUSE_SLOP = 4
const TOUCH_SLOP = 10
const SCROLL_ZONE = 70

export type DragMode = 'move' | 'start' | 'end'

/** One column of time: a day and what is on it. */
export interface Column {
  date: string
  blocks: Block[]
}

/** What is being dragged: a block on a day, or an activity not yet on one. */
export interface Source {
  id: string
  label: string
  date?: string
  startMin: number | null
  lengthMin: number
}

export interface Drag {
  id: string
  mode: DragMode
  /** The day it is over, and how far across that is from its own, in pixels. */
  date: string
  across: number
  /** Where the block is drawn: under the pointer while held, or at its landing place. */
  shown: Slot
  /** Where it will land, or null when there is no room. */
  landing: Slot | null
  noRoom: boolean
  /** Neighbours giving way to an edge being pulled into them. */
  moved: Moved[]
  /** Set for an activity from the tray, which follows the pointer until it lands. */
  ghost: { x: number; y: number; label: string } | null
}

interface Options {
  timeline: RefObject<HTMLElement | null>
  columns: Column[]
  range: Range
  pxPerMin: number
  onDrop: (source: Source, to: Slot & { date: string }, mode: DragMode, moved: Moved[]) => Promise<boolean>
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
  }, [options.columns])
  useEffect(() => () => stop.current?.(), [])

  function begin(e: ReactPointerEvent<HTMLElement>, block: Source, mode: DragMode) {
    if (e.button !== 0 || !e.isPrimary || stop.current || settling.current) return
    e.stopPropagation()
    const { pointerId, clientX: x0, clientY: y0 } = e
    const touch = e.pointerType === 'touch'
    // The range can stretch as the clock moves, so it is fixed for the length of the drag.
    const { range, pxPerMin, columns } = latest.current
    const lanes = [...latest.current.timeline.current!.querySelectorAll<HTMLElement>('.lane')]
    const laneAt = (px: number) => {
      const n = lanes.findIndex((l) => px < l.getBoundingClientRect().right)
      return n < 0 ? lanes.length - 1 : n
    }
    const home = Math.max(0, columns.findIndex((c) => c.date === block.date))
    const othersOn = (n: number) => columns[n].blocks.filter((b) => b.id !== block.id)
    const minuteAt = (y: number) =>
      range.from + (y - latest.current.timeline.current!.getBoundingClientRect().top) / pxPerMin
    const from = block.startMin
    const grab =
      from === null
        ? Math.min(block.lengthMin / 2, 30)
        : minuteAt(y0) - (mode === 'end' ? from + block.lengthMin : from)
    let x = x0
    let y = y0
    let lifted = false
    let current: Drag | null = null
    let frame = 0

    const update = () => {
      const wanted = minuteAt(y) - grab
      if (mode === 'move') {
        const box = latest.current.timeline.current!.getBoundingClientRect()
        const over = from !== null || (x >= box.left && x <= box.right)
        const lane = laneAt(x)
        const start = over ? nearestFit(othersOn(lane), wanted, block.lengthMin, range) : null
        const free = Math.min(Math.max(wanted, range.from), range.to - block.lengthMin)
        current = {
          id: block.id,
          mode,
          date: columns[lane].date,
          across: from === null ? 0 : lanes[lane].getBoundingClientRect().left - lanes[home].getBoundingClientRect().left,
          shown: { startMin: free, lengthMin: block.lengthMin },
          landing: start === null ? null : { startMin: start, lengthMin: block.lengthMin },
          noRoom: over && start === null,
          moved: [],
          ghost: from === null ? { x, y, label: block.label } : null,
        }
      } else {
        // Always from where things began, so going back within the same drag puts neighbours back too.
        const { slot, moved } = stretch(othersOn(home), { startMin: from!, lengthMin: block.lengthMin }, mode, wanted, range)
        current = { id: block.id, mode, date: columns[home].date, across: 0, shown: slot, landing: slot, noRoom: false, moved, ghost: null }
      }
      setDrag(current)
    }

    const loop = () => {
      const top = (document.querySelector('.bar')?.clientHeight ?? 40) + SCROLL_ZONE / 2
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
      const date = current?.date ?? ''
      if (!slot || ((from === null || date === columns[home].date) && slot.startMin === block.startMin && slot.lengthMin === block.lengthMin)) {
        setDrag(null)
        return
      }
      settling.current = true
      setDrag({ ...current!, shown: slot, landing: null, noRoom: false, ghost: null })
      if (!(await latest.current.onDrop(block, { ...slot, date }, mode, current!.moved))) {
        settling.current = false
        setDrag(null)
      }
    }

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      x = ev.clientX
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
