// Only handle page navigations. Never cache school records, API responses or submissions.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode !== 'navigate' ||
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Marthington SMS</title>
<style>body{background:#fffdf6;color:#103e36;font:18px/1.5 system-ui;margin:16vh auto;padding:24px;max-width:420px}button{background:#105846;color:white;padding:14px 24px;font:inherit;border:0;border-radius:12px}</style>
<strong>Marthington SMS</strong><h1>You’re offline</h1><p>Reconnect to open your school portal. If you were taking a test, the timer continues while you’re away.</p>
<button onclick="location.reload()">Try again</button></html>`,
          {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          },
        ),
    ),
  );
});

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('push', event => {
  const test = event.data?.text() === '{"test":true}';
  event.waitUntil(self.registration.showNotification('Marthington SMS', {
    body: test ? 'Test successful. Notifications are working.' : 'You have new school updates. Open Alerts to review them.',
    icon: '/app-192.png',
    tag: test ? 'sms-test' : 'sms-inbox',
    renotify: true
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/notifications', self.location.origin).href;
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const inbox = windows.find(client => client.url === url);
    if (inbox) return inbox.focus();
    return self.clients.openWindow(url);
  })());
});
