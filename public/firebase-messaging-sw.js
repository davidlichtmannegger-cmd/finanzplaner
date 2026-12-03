// Empfängt den Push „Arthur ruft an“ (Firebase Cloud Messaging als normaler Web-Push) und zeigt ihn an.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'Arthur', body: event.data ? event.data.text() : '' } };
  }
  const n = payload.notification || {};
  const data = payload.data || {};
  const isCall = data.art === 'anruf';
  event.waitUntil(
    self.registration.showNotification(n.title || (isCall ? 'Arthur ruft an' : 'Arthur'), {
      body: n.body || '',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: isCall ? 'anruf' : undefined,
      renotify: isCall,
      requireInteraction: isCall,
      data
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => 'focus' in w);
      return open ? open.focus() : self.clients.openWindow('./');
    })
  );
});
