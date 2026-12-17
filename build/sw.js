// SON NÖBET offline cache (service worker runtime).
// The build (build/offline.ts) prepends: self.__SON_NOBET_SW = { version, files, index }.
//
// - install: caches every file of this build; refuses itself if the cached index.html is
//   not this build's (a CDN can briefly serve a mixed deploy) — the browser retries later.
// - activate: deletes this game's older caches only (other projects share the origin) and
//   takes control of the open page, so the first visit is covered too.
// - fetch: the game page and its files come from the cache; anything else, or anything
//   missing, goes to the network as usual.
// A new version waits until every page of the old one is closed, so a running game is
// never switched mid-night; it starts on the next launch.
const { version, files, index } = self.__SON_NOBET_SW;
const PREFIX = 'son-nobet-';
const CACHE = PREFIX + version;
const SCOPE = self.registration.scope;
const at = (path) => new URL(path, SCOPE).href;
const PAGE = at('index.html');

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Hashed files (assets/) are safe to take from the HTTP cache; the page, manifest
      // and icons keep their names between deploys, so those bypass it.
      await cache.addAll(
        files.map((f) => new Request(at(f), { cache: f.startsWith('assets/') ? 'default' : 'reload' })),
      );
      const page = await cache.match(PAGE, { ignoreVary: true });
      const hash = page ? await sha256Hex(await page.arrayBuffer()) : '';
      if (hash !== index) {
        await caches.delete(CACHE);
        throw new Error('son-nobet: index.html does not belong to this build');
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const url = new URL(request.url);
  const isGamePage = request.mode === 'navigate' && (url.href.split(/[?#]/)[0] === SCOPE || url.pathname === new URL(PAGE).pathname);
  if (request.mode === 'navigate' && !isGamePage) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // One response per address in this cache, so Vary is ignored: a host that sends
      // `Vary: Origin` (vite preview does) would otherwise miss every module script and
      // stylesheet, whose requests carry an Origin header the cached ones lack.
      const hit = await cache.match(isGamePage ? PAGE : request, { ignoreVary: true });
      return hit ?? fetch(request);
    })(),
  );
});
