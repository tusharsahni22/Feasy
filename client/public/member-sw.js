/* Feasy member PWA service worker.
   Scope: member area only (/member, /member/login).
   - Caches the app shell + static assets for offline member UI.
   - NEVER caches /api/* (auth/member data) or staff/admin pages.
   - Versioned cache; old versions deleted on activate. */
const VERSION = 'feasy-member-v1';
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const SHELL_URLS = ['/member', '/member/login', '/manifest.webmanifest', '/icons/icon.svg', '/icons/maskable.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isMemberPath(pathname) {
  return pathname === '/member' || pathname.startsWith('/member/');
}
function isStaticAsset(pathname) {
  return pathname.startsWith('/assets/') || pathname.startsWith('/icons/')
    || /\.(?:js|css|png|jpg|jpeg|svg|ico|woff2?)$/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never touch API/auth or non-member pages (landing, staff/admin, check-in).
  if (url.pathname.startsWith('/api/')) return;
  const isNavigation = request.mode === 'navigate';
  if (isNavigation && !isMemberPath(url.pathname)) return;
  if (!isNavigation && !isStaticAsset(url.pathname) && url.pathname !== '/manifest.webmanifest') return;

  if (isNavigation) {
    // Network-first for member pages; offline falls back to cached shell.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('/member', copy)).catch(() => {});
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match('/member'))
            || (await cache.match('/member/login'))
            || new Response(
              '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'
              + '<body style="background:#0a0e1a;color:#e9edf7;font-family:sans-serif;text-align:center;padding:48px 20px">'
              + '<h1>Feasy Member</h1><p>You are offline. Reconnect and reopen the app.</p></body>',
              { headers: { 'Content-Type': 'text/html' } }
            );
        })
    );
    return;
  }

  // Static assets: cache-first, then network (hashed filenames are immutable).
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    }))
  );
});
