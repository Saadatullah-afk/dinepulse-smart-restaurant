const CACHE = 'dinepulse-shell-v5';
const SHELL = ['/icon.svg', '/manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (
    e.request.mode === 'navigate' ||
    /\.(js|css|html)$/i.test(url.pathname) ||
    url.pathname === '/' ||
    url.pathname.startsWith('/r/') ||
    /^\/(register|staff|owner|counter|kitchen|waiter)(\/|$)/.test(url.pathname)
  ) {
    return; // Always load fresh app code from network
  }
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
