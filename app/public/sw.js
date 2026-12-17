const CACHE = 'obshchestvovedenie-shell-v2';
const DATA_CACHE = 'obshchestvovedenie-data-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/offline-assets.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(CACHE);
    await shell.addAll(SHELL);
    const response = await fetch('/offline-assets.json');
    if (!response.ok) throw new Error('Offline asset manifest unavailable');
    const assets = await response.json();
    const data = await caches.open(DATA_CACHE);
    // Cache independently: one missing optional file must not cancel the whole install.
    for (let i = 0; i < assets.length; i += 12) {
      await Promise.allSettled(assets.slice(i, i + 12).map(async (url) => {
        const file = await fetch(url);
        if (file.ok) await data.put(url, file);
      }));
    }
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('obshchestvovedenie-') && ![CACHE, DATA_CACHE].includes(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/data/')) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return new Response('Этот материал ещё не сохранён для офлайн-доступа. Подключитесь к интернету и повторите попытку.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/')) || Response.error()));
  }
});
