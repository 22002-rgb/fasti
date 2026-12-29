import { type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

export const WIDE = '(min-width: 900px)'
const GAP = 10
const EDGE = 12

// Cards open beside whatever was last pressed, so remember where that was.
let pressed: DOMRect | null = null
const remember = (el: Element | null, y?: number) => {
  const box = (el?.closest('.block') ?? el?.closest('button, a, input, select') ?? el)?.getBoundingClientRect()
  if (!box) return
  // Open time can be hours tall, so there the pointer's own height is what matters.
  pressed = box.height > 160 && y !== undefined ? new DOMRect(box.x, y - 12, box.width, 24) : box
}
window.addEventListener('pointerdown', (e) => remember(e.target as Element, e.clientY), true)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') remember(document.activeElement)
}, true)

let dismissedBy: Event | null = null
/** True when this same press has just closed a card, so it should do nothing more. */
export const justDismissed = (e: Event) => e === dismissedBy

/**
 * A card beside the thing it belongs to, or a sheet from the bottom on a phone.
 * Escape, a press elsewhere, or a swipe down closes it.
 */
export function Panel(p: {
  title: string
  onClose: () => void
  children: ReactNode
  /** Hides the heading when the content is its own title. */
  bare?: boolean
  /** Sits near the top of the screen instead of beside something. */
  centred?: boolean
  /** Stays low on a phone, so the day above it can still be seen and dragged. */
  low?: boolean
}) {
  const box = useRef<HTMLElement>(null)
  const close = useRef(p.onClose)
  close.current = p.onClose

  useLayoutEffect(() => {
    const el = box.current!
    const anchor = pressed
    const place = () => {
      if (!window.matchMedia(WIDE).matches || p.centred || !anchor) {
        el.style.left = el.style.top = ''
        return
      }
      const { offsetWidth: w, offsetHeight: h } = el
      const right = anchor.right + GAP
      const left = anchor.left - GAP - w
      const x = right + w + EDGE <= innerWidth ? right : left >= EDGE ? left : innerWidth - w - EDGE
      el.style.left = `${Math.max(EDGE, x)}px`
      el.style.top = `${Math.max(EDGE, Math.min(anchor.top - 6, innerHeight - h - EDGE))}px`
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    window.addEventListener('resize', place)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [p.centred])

  useEffect(() => {
    const el = box.current!
    const before = document.activeElement as HTMLElement | null
    if (!el.contains(before)) el.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      close.current()
    }
    const press = (e: MouseEvent) => {
      const target = e.target as Element
      if (el.contains(target) || !target.isConnected) return
      if (target.closest('.panel, .notice, [data-selected]')) return
      dismissedBy = e
      close.current()
    }
    window.addEventListener('keydown', key)
    document.addEventListener('click', press, true)
    // On Android the back gesture closes the sheet instead of leaving the screen.
    const Watcher = (window as { CloseWatcher?: new () => EventTarget & { destroy(): void } }).CloseWatcher
    const back = Watcher && !window.matchMedia(WIDE).matches ? new Watcher() : null
    back?.addEventListener('close', () => close.current())
    return () => {
      back?.destroy()
      window.removeEventListener('keydown', key)
      document.removeEventListener('click', press, true)
      // Hand the keyboard back to where it was, unless it has already moved on.
      const lost = document.activeElement === document.body || document.activeElement === null
      if (lost && before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  const swipe = (e: PointerEvent<HTMLElement>) => {
    if (window.matchMedia(WIDE).matches || (e.target as Element).closest('button')) return
    const el = box.current!
    const y0 = e.clientY
    let dy = 0
    const move = (ev: globalThis.PointerEvent) => {
      dy = Math.max(0, ev.clientY - y0)
      el.style.transform = `translateY(${dy}px)`
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      el.style.transform = ''
      if (dy > 70) close.current()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return createPortal(
    <section
      ref={box}
      className="panel"
      aria-label={p.title}
      tabIndex={-1}
      data-centred={p.centred ? '' : undefined}
      data-low={p.low ? '' : undefined}
    >
      <div className="panel-head" onPointerDown={swipe}>
        {!p.bare && <h2>{p.title}</h2>}
        <button type="button" className="icon-button" aria-label="Close" onClick={p.onClose}><Icon name="close" /></button>
      </div>
      {p.children}
    </section>,
    document.body,
  )
}
