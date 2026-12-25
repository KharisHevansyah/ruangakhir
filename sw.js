const CACHE_NAME = 'ruang-akhir-v2';
const SHELL = ['/', '/index.html', '/config.js', '/manifest.json', '/js/schema.js', '/js/offline.js', '/js/gcal.js', '/js/automation.js', '/js/auto-runner.js', '/js/features-ui.js'];
const EXTERNAL = /(?:googleapis\.com|accounts\.google\.com|workers\.dev)/i;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || EXTERNAL.test(url.hostname)) return;

  const networkFirst = request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/config.js';
  event.respondWith(networkFirst
    ? fetch(request).then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        return response;
      }).catch(() => caches.match(request).then(response => response || caches.match('/')))
    : caches.match(request).then(cached => cached || fetch(request).then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        return response;
      }))
  );
});

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(self.registration.showNotification(data.title || 'Ruang Akhir', {
    body: data.body || '',
    icon: data.icon || '/apple-touch-icon.png',
    data: data.data || { url: '/' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const client = clients.find(c => 'focus' in c);
    return client ? client.focus() : self.clients.openWindow('/');
  }));
});

self.addEventListener('sync', event => {
  if (event.tag === 'ra-sync') {
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients =>
      Promise.all(clients.map(client => client.postMessage({ type: 'RA_SYNC_REQUEST' })))
    ));
  }
});
