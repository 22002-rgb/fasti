// Loaded by the service worker. Shows check-ins even when Fasti is closed.
self.addEventListener('push', (event) => {
  const { title = 'Fasti', body = '' } = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(title, { body, icon: '/icon-192.png', tag: title }),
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
