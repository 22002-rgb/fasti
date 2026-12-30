// Loaded by the service worker. Shows what is left of the day, and reminders, even when Fasti is closed.
self.addEventListener('push', (event) => {
  const notice = event.data ? event.data.json() : {}
  const { title = 'Fasti', body = '', tag = title, at, checkin } = notice
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      // A new one with the same tag still makes itself heard and felt.
      renotify: true,
      silent: false,
      vibrate: [180, 90, 180],
      timestamp: at,
      icon: '/icon-192.png',
      badge: '/badge.png',
      data: notice,
      actions: checkin ? [{ action: 'kept', title: checkin.many ? 'All kept' : 'Kept' }, { action: 'open', title: 'Open' }] : [],
    }),
  )
})

const open = async (go) => {
  const [window] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!window) return self.clients.openWindow(`/${go}`)
  window.postMessage({ go })
  return window.focus()
}
// Answered without opening the app. If that cannot be done, the app opens on the day instead.
const kept = async ({ date }, go) => {
  const sent = await fetch('/api/checkin', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date }),
  }).catch(() => null)
  if (!sent || !sent.ok) return open(go)
}
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { date, checkin } = event.notification.data ?? {}
  const go = date ? `#today/${date}` : '#today'
  event.waitUntil(event.action === 'kept' && checkin ? kept(checkin, go) : open(go))
})
