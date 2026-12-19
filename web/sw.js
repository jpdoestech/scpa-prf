const version = '__PRF_BUILD_ID__';
const publicScripts = new Set(__PRF_STATIC_ASSETS__);
const cachePrefix = 'strellas-prf-public-';
const cacheName = cachePrefix + version;

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
        .map(key => caches.delete(key)));
    } catch { /* Storage policy does not prevent online use. */ }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'activate-prf-update' && event.data.version === version) {
    event.waitUntil(self.skipWaiting());
  }
});

function offlinePage() {
  return new Response(`<!doctype html>
    <html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f5f5f1">
    <title>Strellas PRF · Offline</title>
    <style>
      body{margin:0;padding:clamp(1rem,7vw,4rem);background:#f5f5f1;color:#103d34;font:1rem/1.5 system-ui,sans-serif}
      main{max-width:31rem;margin:0 auto;padding:1.4rem;background:white;border-radius:.8rem}
      h1{font-size:1.55rem;line-height:1.2}
      a{display:inline-flex;align-items:center;min-height:44px;padding:0 .9rem;border-radius:.6rem;background:#146652;color:white}
    </style>
    <main><p>Strellas Personnel Requisition Portal</p><h1>You’re offline</h1>
    <p>Reconnect to open the portal and access your requests.</p><a href="/">Try again</a></main></html>`, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function publicScript(request) {
  // The generated allowlist bounds this cache to the release’s public chunks.
  const cache = await caches.open(cacheName).catch(() => null);
  const cached = await cache?.match(request.url).catch(() => null);
  if (cached) return cached;
  // Check anonymous access on the network, since the HTTP cache may contain a signed-in response.
  const response = await fetch(request, { cache: 'no-store', credentials: 'omit', redirect: 'manual' });
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
    // Protected previews can serve the module with the browser's session. Keep it out of the public cache.
    return fetch(request);
  }
  const contentType = response.headers.get('Content-Type') ?? '';
  if (cache && response.status === 200 && !response.redirected
    && /^(text|application)\/(java|ecma)script(?:;|$)/i.test(contentType)
    && !/\b(?:private|no-store)\b/i.test(response.headers.get('Cache-Control') ?? '')) {
    await cache.put(request.url, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization')) return;
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(offlinePage));
  } else if (request.destination === 'script' && !url.search && publicScripts.has(url.pathname)) {
    event.respondWith(publicScript(request));
  }
});


// Push payloads are deliberately ignored: lock-screen alerts never expose PRF data.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Strellas PRF', {
    body: 'You may have a request update. Open the portal to review it.',
    tag: 'prf-update',
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) await existing.focus();
    else await self.clients.openWindow('/');
  })());
});
