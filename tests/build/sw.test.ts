import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { swSource } from '../../build/offline';

const SCOPE = 'https://x.test/Game/';
const runtime = readFileSync(fileURLToPath(new URL('../../build/sw.js', import.meta.url)), 'utf8');
const hrefOf = (r: Request | string) => (typeof r === 'string' ? r : r.url);

/** Cache Storage and the network, enough for the worker's own calls. */
class FakeCache {
  readonly held = new Map<string, string>();
  constructor(private readonly net: (url: string) => string) {}
  async match(r: Request | string) {
    const body = this.held.get(hrefOf(r));
    return body === undefined ? undefined : new Response(body);
  }
  async put(r: Request | string, res: Response) {
    this.held.set(hrefOf(r), await res.text());
  }
  async add(r: Request | string) {
    this.held.set(hrefOf(r), this.net(hrefOf(r)));
  }
  async addAll(rs: Request[]) {
    for (const r of rs) await this.add(r);
  }
}

let stores: Map<string, FakeCache>;
let asked: string[];
const net = (url: string) => {
  asked.push(url.slice(SCOPE.length));
  return url.endsWith('index.html') ? 'page' : `net ${url.slice(SCOPE.length)}`;
};

function worker(version: string, files: string[], later: string[]) {
  const on: Record<string, (e: unknown) => void> = {};
  const index = createHash('sha256').update('page').digest('hex');
  const self = {
    registration: { scope: SCOPE },
    clients: { claim: async () => {} },
    addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f),
  };
  const caches = {
    open: async (k: string) => {
      if (!stores.has(k)) stores.set(k, new FakeCache(net));
      return stores.get(k)!;
    },
    keys: async () => [...stores.keys()],
    delete: async (k: string) => stores.delete(k),
  };
  runInNewContext(swSource({ version, files, later, index }, runtime), { self, caches, URL, Request, Response, crypto, Set, fetch: async (r: Request) => new Response(net(r.url)) });
  const send = async (type: string, extra: object = {}) => {
    const waits: Promise<unknown>[] = [];
    on[type]!({ waitUntil: (p: Promise<unknown>) => waits.push(p), ...extra });
    await Promise.all(waits);
  };
  return { send, held: () => [...(stores.get(`son-nobet-${version}`)?.held.keys() ?? [])].map((u) => u.slice(SCOPE.length)).sort() };
}

beforeEach(() => {
  stores = new Map();
  asked = [];
});

describe('the service worker', () => {
  const files = ['assets/main-A.js', 'assets/small-A.webp', 'index.html'];
  const later = ['assets/large-A.webp'];

  it('caches what everyone needs at first, and the large pictures once the page says it used them', async () => {
    const w = worker('1', files, later);
    await w.send('install');
    await w.send('activate');
    expect(w.held()).toEqual(files);
    await w.send('message', { data: { keep: [`${SCOPE}assets/large-A.webp`, `${SCOPE}other.txt`, 'https://evil.test/x'] } });
    expect(w.held()).toEqual([...files, ...later].sort());
    await w.send('message', { data: null });
  });

  it('an update downloads only what changed, keeps the large pictures already there and drops the old cache', async () => {
    const old = worker('1', files, later);
    await old.send('install');
    await old.send('message', { data: { keep: [`${SCOPE}assets/large-A.webp`] } });
    asked = [];
    const next = worker('2', ['assets/main-B.js', 'assets/small-A.webp', 'index.html'], later);
    await next.send('install');
    // The page keeps its name between versions, so it is always asked for.
    expect(asked.sort()).toEqual(['assets/main-B.js', 'index.html']);
    await next.send('activate');
    expect(next.held()).toEqual(['assets/large-A.webp', 'assets/main-B.js', 'assets/small-A.webp', 'index.html']);
    expect([...stores.keys()]).toEqual(['son-nobet-2']);
  });
});
