/**
 * Keeps an installed Fasti current. Phones rarely close an app fully, so it looks for a new
 * version each time it comes back into view, and moves to it only when nothing can be lost.
 */
export function startUpdates() {
  const workers = navigator.serviceWorker
  if (!workers) return () => {}
  // The first install also takes control, but there is no older version to replace.
  let had = workers.controller !== null
  let ready = false
  let touched = false

  const busy = () =>
    // Open panels, unsaved codes and half-typed text all stop a reload, even out of view:
    // someone copying recovery codes into another app has only left for a moment.
    document.querySelector('.panel, [data-keep]') !== null ||
    document.activeElement?.matches('input, textarea, select, [contenteditable]') === true

  const move = () => {
    if (ready && !busy() && (document.hidden || !touched)) location.reload()
  }
  const changed = () => {
    if (!had) {
      had = true
      return
    }
    ready = true
    move()
  }
  const seen = () => {
    if (document.hidden) return move()
    touched = false
    move()
    // Offline, this fails quietly and the next return to view tries again.
    void workers.getRegistration().then((r) => r?.update()).catch(() => {})
  }
  // Once someone starts using this visit, wait, so a reload never takes away their undo.
  const touch = () => (touched = true)

  workers.addEventListener('controllerchange', changed)
  document.addEventListener('visibilitychange', seen)
  window.addEventListener('pointerdown', touch, true)
  window.addEventListener('keydown', touch, true)
  return () => {
    workers.removeEventListener('controllerchange', changed)
    document.removeEventListener('visibilitychange', seen)
    window.removeEventListener('pointerdown', touch, true)
    window.removeEventListener('keydown', touch, true)
  }
}
