/* Feasy admin PWA service worker.
   Registered only on the admin host (see AdminMobile.jsx) with scope '/',
   so it controls the admin panel only — the member PWA (scope '/member'
   on the main host) and landing page are unaffected.
   - Network-first for navigations; offline falls back to cached shell.
   - NEVER caches /api/* (auth/staff data) or error responses.
   - Versioned cache; old versions deleted on activate.
   - Update prompt: page sends SKIP_WAITING, then reloads. */
const VERSION = 'feasy-admin-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const SHELL_URLS = ['/', '/admin-manifest.webmanifest', '/icons/icon.svg', '/icons/maskable.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(SHELL_URLS.map((u) =>
        fetch(u).then((r) => (r.ok ? cache.put(u, r) : undefined)).catch(() => {})
      )))
      // No automatic skipWaiting: the page prompts ("update available")
      // and sends SKIP_WAITING on accept, like the member app.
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

function isStaticAsset(pathname) {
  return pathname.startsWith('/assets/') || pathname.startsWith('/icons/')
    || /\.(?:js|css|png|jpg|jpeg|svg|ico|woff2?)$/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never touch API/auth data.
  if (url.pathname.startsWith('/api/')) return;
  const isNavigation = request.mode === 'navigate';
  if (!isNavigation && !isStaticAsset(url.pathname)
    && url.pathname !== '/admin-manifest.webmanifest') return;

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const type = response.headers.get('content-type') || '';
          if (response.ok && type.includes('text/html')) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match('/'))
            || new Response(
              '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'
              + '<body style="background:#0e1220;color:#e9edf7;font-family:sans-serif;text-align:center;padding:48px 20px">'
              + '<h1>Feasy Admin</h1><p>You are offline. Reconnect and reopen the app.</p></body>',
              { headers: { 'Content-Type': 'text/html' } }
            );
        })
    );
    return;
  }

  // Static assets: hashed /assets/* immutable (cache-first);
  // unhashed files (icons, manifest) revalidate in background.
  const immutable = url.pathname.startsWith('/assets/');
  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request).then((response) => {
        /* Never cache an HTML SPA-fallback response as a JS/CSS asset —
           that blanks the app after a deploy. */
        const type = response.headers.get('content-type') || '';
        const htmlForAsset = type.includes('text/html')
          && url.pathname !== '/admin-manifest.webmanifest';
        if (response.ok && !htmlForAsset) cache.put(request, response.clone()).catch(() => {});
        return response;
      });
      if (cached) {
        if (!immutable) network.catch(() => {});
        return cached;
      }
      return network;
    })
  );
});
