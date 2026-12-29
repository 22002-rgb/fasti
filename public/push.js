// Loaded by the service worker. Shows check-ins and reminders even when Fasti is closed.
self.addEventListener('push', (event) => {
  const { title = 'Fasti', body = '', tag = title } = event.data ? event.data.json() : {}
  event.waitUntil(
    // A new one with the same tag still makes itself heard.
    self.registration.showNotification(title, { body, tag, renotify: true, icon: '/icon-192.png' }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((open) =>
      open.length ? open[0].focus() : self.clients.openWindow('/'),
    ),
  )
})
