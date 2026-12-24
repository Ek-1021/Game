// SON NÖBET offline cache (service worker runtime).
// The build (build/offline.ts) prepends: self.__SON_NOBET_SW = { version, files, later, index }.
//
// - install: caches every file of this build, but for those only some players need (`later`). What
//   an older cache of the game already holds is taken from there, not downloaded again. Refuses itself if the cached index.html is
//   not this build's (a CDN can briefly serve a mixed deploy) — the browser retries later.
// - activate: deletes this game's older caches only (other projects share the origin) and
//   takes control of the open page, so the first visit is covered too.
// - message { keep: [address, …] }: the page used these; those of `later` are cached from now on.
// - fetch: the game page and its files come from the cache; anything else, or anything
//   missing, goes to the network as usual.
// A new version waits until every page of the old one is closed, so a running game is
// never switched mid-night; it starts on the next launch.
const { version, files, later, index } = self.__SON_NOBET_SW;
const PREFIX = 'son-nobet-';
const CACHE = PREFIX + version;
const SCOPE = self.registration.scope;
const at = (path) => new URL(path, SCOPE).href;
const PAGE = at('index.html');
const LATER = new Set(later.map(at));

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** This game's caches from earlier versions. */
async function olderCaches() {
  const keys = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
  return Promise.all(keys.map((k) => caches.open(k)));
}

/** The same file in an earlier version's cache. A name under assets/ holds a hash of the bytes: same name, same file. */
async function fromOlder(older, url) {
  if (!url.startsWith(at('assets/'))) return undefined;
  for (const c of older) {
    const hit = await c.match(url, { ignoreVary: true });
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const older = await olderCaches();
      const missing = [];
      for (const f of files) {
        const had = await fromOlder(older, at(f));
        if (had) await cache.put(at(f), had);
        // Hashed files (assets/) are safe to take from the HTTP cache; the page, manifest
        // and icons keep their names between deploys, so those bypass it.
        else missing.push(new Request(at(f), { cache: f.startsWith('assets/') ? 'default' : 'reload' }));
      }
      await cache.addAll(missing);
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
      const cache = await caches.open(CACHE);
      const older = await olderCaches();
      for (const url of LATER) {
        const had = await fromOlder(older, url);
        if (had && !(await cache.match(url, { ignoreVary: true }))) await cache.put(url, had);
      }
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const keep = event.data && Array.isArray(event.data.keep) ? event.data.keep : [];
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of keep) {
        if (!LATER.has(url) || (await cache.match(url, { ignoreVary: true }))) continue;
        // The page has just loaded it, so this comes from the browser's own cache.
        await cache.add(url).catch(() => {});
      }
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
