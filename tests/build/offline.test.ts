import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { neededLater, precacheList, sha256Hex, swSource, versionOf } from '../../build/offline';

const enc = (s: string) => new TextEncoder().encode(s);

describe('precacheList (what the game needs to start offline)', () => {
  const built = [
    'index.html',
    'lab.html',
    'sw.js',
    'manifest.webmanifest',
    'icons/icon-192.png',
    'assets/main-AAAA.js',
    'assets/main-AAAA.js.map',
    'assets/main-BBBB.css',
    'assets/rig-view-CCCC.js',
    'assets/city-worker-DDDD.js',
    'assets/city-worker-DDDD.js.map',
    'assets/barlow-latin-400-normal-EEEE.woff2',
    'assets/barlow-latin-400-normal-FFFF.woff',
  ];

  it('keeps the page, scripts, styles, worker, fonts, manifest and icons', () => {
    const list = precacheList(built);
    for (const f of [
      'index.html',
      'manifest.webmanifest',
      'icons/icon-192.png',
      'assets/main-AAAA.js',
      'assets/main-BBBB.css',
      'assets/rig-view-CCCC.js',
      'assets/city-worker-DDDD.js',
      'assets/barlow-latin-400-normal-EEEE.woff2',
      'assets/barlow-latin-400-normal-FFFF.woff',
    ]) {
      expect(list, f).toContain(f);
    }
  });

  it('leaves out source maps, the developer lab page and the service worker itself', () => {
    const list = precacheList(built);
    expect(list.filter((f) => f.endsWith('.map'))).toEqual([]);
    expect(list).not.toContain('lab.html');
    expect(list).not.toContain('sw.js');
  });

  it('is sorted and free of duplicates, so the same build always gives the same list', () => {
    const list = precacheList([...built, 'index.html', 'assets/main-AAAA.js']);
    expect(list).toEqual([...new Set(list)].sort());
    expect(precacheList([...built].reverse())).toEqual(precacheList(built));
  });
});

describe('neededLater', () => {
  it('is the city\'s large pictures only', () => {
    expect(neededLater('src/assets/city/brick_col.webp')).toBe(true);
    expect(neededLater('src/assets/city/brick_nrm.jpg')).toBe(true);
    for (const f of ['src/assets/city/brick_col.s.webp', 'src/assets/city/brick_nrm.s.jpg', 'src/assets/city/kit.bin', 'src/assets/city/props.bin', 'src/assets/models/soldier.webp']) expect(neededLater(f), f).toBe(false);
  });
});

describe('sha256Hex', () => {
  it('matches the standard test vector', () => {
    expect(sha256Hex(enc('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('versionOf (names the cache; a new one makes browsers install the update)', () => {
  const files: [string, Uint8Array][] = [
    ['index.html', enc('<html>a</html>')],
    ['assets/main-AAAA.js', enc('console.log(1)')],
  ];

  it('is stable for the same files', () => {
    expect(versionOf(files)).toBe(versionOf(files.map(([n, b]) => [n, b.slice()] as [string, Uint8Array])));
  });

  it('changes when any byte of any file changes', () => {
    const changed: [string, Uint8Array][] = [files[0]!, ['assets/main-AAAA.js', enc('console.log(2)')]];
    expect(versionOf(changed)).not.toBe(versionOf(files));
  });

  it('changes when a file is added or renamed', () => {
    expect(versionOf([...files, ['icons/a.png', enc('x')]])).not.toBe(versionOf(files));
    expect(versionOf([files[0]!, ['assets/main-ZZZZ.js', files[1]![1]]])).not.toBe(versionOf(files));
  });

  it('is short, lowercase hex (it goes into a cache name)', () => {
    expect(versionOf(files)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('swSource (the emitted sw.js)', () => {
  const manifest = { version: '0123456789abcdef', files: ['index.html', 'assets/main-AAAA.js'], later: ['assets/brick_col-CCCC.webp'], index: 'f'.repeat(64) };
  const runtime = 'self.addEventListener("fetch", () => {});\n';

  it('starts with the build manifest as a plain script assignment, followed by the runtime', () => {
    const src = swSource(manifest, runtime);
    const first = src.split('\n')[0]!;
    expect(first.startsWith('self.__SON_NOBET_SW = ')).toBe(true);
    expect(JSON.parse(first.slice('self.__SON_NOBET_SW = '.length).replace(/;$/, ''))).toEqual(manifest);
    expect(src.endsWith(runtime)).toBe(true);
  });

  it('has no module syntax, so it registers as a classic service worker everywhere', () => {
    expect(swSource(manifest, runtime)).not.toMatch(/^\s*(import|export)\s/m);
  });
});

describe('the service worker at work', () => {
  it('leaves requests to other hosts, and anything sent, to the network: nothing of theirs is cached', () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const self = {
      __SON_NOBET_SW: { version: 'v', files: [], later: [], index: '' },
      registration: { scope: 'https://ek-1021.github.io/Game/' },
      addEventListener: (type: string, fn: (event: unknown) => void) => void (listeners[type] = fn),
    };
    const caches = { open: async () => ({ match: async () => undefined }) };
    new Function('self', 'caches', 'fetch', readFileSync(new URL('../../build/sw.js', import.meta.url), 'utf8'))(self, caches, async () => null);
    const answers = (url: string, method = 'GET'): boolean => {
      let answered = false;
      listeners.fetch!({ request: { url, method, mode: 'cors' }, respondWith: () => void (answered = true) });
      return answered;
    };
    expect(answers('https://ek-1021.github.io/Game/assets/main.js')).toBe(true);
    expect(answers('https://counter.example.workers.dev/v1/stats')).toBe(false);
    expect(answers('https://counter.example.workers.dev/v1/sync', 'POST')).toBe(false);
    expect(answers('https://ek-1021.github.io/Game/assets/main.js', 'POST')).toBe(false);
  });
});
