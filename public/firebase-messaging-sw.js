/* Background push notification handler for Aimbook (Web Push / FCM).
 * Wakes locked phone screens and displays notifications even when Aimbook is closed.
 */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Aimbook', body: event.data.text() } };
  }
  const title = payload.notification?.title || payload.data?.title || 'Aimbook Reminder';
  const body =
    payload.notification?.body || payload.data?.body || 'New update in your Squad room.';
  const tag = payload.data?.type || 'aimbook-alert';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      vibrate: [200, 100, 200],
      data: payload.data || {},
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    }),
  );
});
