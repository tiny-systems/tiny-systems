'use strict';
// Shows the Mac's push messages, and opens the page when one is tapped.
// No caching: the page is only useful while it can reach the Mac.
self.addEventListener('push', (ev) => {
  let m = {};
  try { m = ev.data ? ev.data.json() : {}; } catch { /* shown generically */ }
  ev.waitUntil(self.registration.showNotification(m.title || 'A helper needs you', {
    body: m.body || '', tag: m.tag || 'tiny', icon: '/icon.png', badge: '/icon.png', data: { url: '/' },
  }));
});
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  ev.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if ('focus' in c) { c.navigate('/').catch(() => {}); return c.focus(); }
    return self.clients.openWindow('/');
  })());
});
