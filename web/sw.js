// Berber Randevu — bildirim servisi (service worker)
// Uygulama kapalıyken gelen bildirimleri gösterir; dokununca uygulamayı açar.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'Berber Randevu', body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Berber Randevu', {
    body: data.body || '',
    tag: data.tag || undefined,
    icon: 'icon-180.png',
    badge: 'icon-180.png',
    data: { url: './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow(event.notification.data?.url || './');
  })());
});
