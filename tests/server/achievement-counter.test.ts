import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { api, GAME_ORIGIN, MAX_BODY, MAX_IDS, STATS_MS, type ApiDeps } from '../../server/achievements/src/api';
import { Counter, NEW_PLAYERS_A_DAY, type Storage } from '../../server/achievements/src/counter';
import worker, { AchievementCounter, type Env } from '../../server/achievements/src/worker';
import { ACHIEVEMENT_IDS } from '../../src/achievements/definitions';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));

const DAY = 86_400_000;
const player = (n: number): string => n.toString(16).padStart(32, '0');

/** A real SQLite database in memory behind the counter's small storage interface; counts the rows it writes. */
function memory(): Storage & { writes: number; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  return {
    db,
    writes: 0,
    exec(query, ...values) {
      const s = db.prepare(query);
      if (/^SELECT/.test(query)) return s.all(...values) as Record<string, unknown>[];
      this.writes += Number(s.run(...values).changes);
      return [];
    },
    atomically(fn) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

describe('the numbers', () => {
  it('counts a player once and each achievement once a player', () => {
    const c = new Counter(memory(), ACHIEVEMENT_IDS);
    expect(c.sync(player(1), [], DAY)).toMatchObject({ players: 1, counts: { firstKill: 0 } });
    expect(c.sync(player(1), ['firstKill'], DAY)).toMatchObject({ players: 1, counts: { firstKill: 1 } });
    expect(c.sync(player(1), ['firstKill', 'firstKill', 'crate'], DAY)).toMatchObject({ players: 1, counts: { firstKill: 1, crate: 1 } });
    expect(c.sync(player(2), ['firstKill'], DAY)).toMatchObject({ players: 2, counts: { firstKill: 2, crate: 1 } });
  });

  it('knows exactly the achievements of the game', () => {
    const c = new Counter(memory(), ACHIEVEMENT_IDS);
    c.sync(player(1), ['firstKill', 'nothingLikeIt', '__proto__', 'constructor'], DAY);
    const { counts } = c.numbers();
    expect(Object.keys(counts)).toEqual([...ACHIEVEMENT_IDS]);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(1);
  });

  it('keeps its numbers over a restart', () => {
    const storage = memory();
    new Counter(storage, ACHIEVEMENT_IDS).sync(player(1), ['crate'], DAY);
    const again = new Counter(storage, ACHIEVEMENT_IDS);
    expect(again.numbers()).toMatchObject({ players: 1, counts: { crate: 1 } });
    expect(again.sync(player(1), ['crate'], DAY)).toMatchObject({ players: 1, counts: { crate: 1 } });
  });

  it('writes two rows for a message with news, whatever its length, and none for one without', () => {
    const storage = memory();
    const c = new Counter(storage, ACHIEVEMENT_IDS);
    storage.writes = 0;
    c.sync(player(1), [...ACHIEVEMENT_IDS], DAY);
    expect(storage.writes).toBe(2);
    c.sync(player(1), [...ACHIEVEMENT_IDS], DAY);
    c.numbers();
    expect(storage.writes).toBe(2);
  });

  it('takes a limited number of new players a day; the ones it knows go on', () => {
    const c = new Counter(memory(), ACHIEVEMENT_IDS);
    for (let i = 0; i < NEW_PLAYERS_A_DAY; i++) expect(c.sync(player(i), [], DAY)).not.toBeNull();
    expect(c.sync(player(NEW_PLAYERS_A_DAY), ['crate'], DAY)).toBeNull();
    expect(c.numbers()).toMatchObject({ players: NEW_PLAYERS_A_DAY, counts: { crate: 0 } });
    expect(c.sync(player(5), ['crate'], DAY)).toMatchObject({ counts: { crate: 1 } });
    expect(c.sync(player(NEW_PLAYERS_A_DAY), [], 2 * DAY)).toMatchObject({ players: NEW_PLAYERS_A_DAY + 1 });
  });

  it('a write that fails changes nothing', () => {
    const storage = memory();
    const c = new Counter(storage, ACHIEVEMENT_IDS);
    c.sync(player(1), [], DAY);
    storage.db.exec("CREATE TRIGGER full BEFORE INSERT ON totals BEGIN SELECT RAISE(ABORT, 'full'); END");
    expect(() => c.sync(player(2), ['crate'], DAY)).toThrow();
    storage.db.exec('DROP TRIGGER full');
    expect(c.numbers()).toMatchObject({ players: 1, counts: { crate: 0 } });
    expect(c.sync(player(2), ['crate'], DAY)).toMatchObject({ players: 2, counts: { crate: 1 } });
  });
});

describe('the addresses', () => {
  const URL_ = 'https://counter.example';
  function make(over: Partial<ApiDeps> = {}) {
    const counter = new Counter(memory(), ACHIEVEMENT_IDS);
    const deps = {
      now: () => DAY,
      sync: vi.fn(async (p: string, ids: string[]) => counter.sync(p, ids, DAY)),
      stats: vi.fn(async () => counter.numbers()),
      allow: vi.fn(async () => true),
      ...over,
    } satisfies ApiDeps;
    return { deps, call: api(deps) };
  }
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request(`${URL_}/v1/sync`, {
      method: 'POST',
      headers: { origin: GAME_ORIGIN, 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('sync answers the numbers, for the game alone to read', async () => {
    const { call } = make();
    const res = await call(post({ player: player(1), ids: ['firstKill'] }));
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://ek-1021.github.io');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ players: 1, counts: { firstKill: 1 } });
  });

  it('refuses what is not a message of the game before it reaches the storage', async () => {
    const { call, deps } = make();
    const ok = { player: player(1), ids: ['firstKill'] };
    const bad: [Request, number][] = [
      [post('not json'), 400],
      [post('null'), 400],
      [post({ ...ok, player: 'me' }), 400],
      [post({ ...ok, player: player(1).toUpperCase().replace('0', 'G') }), 400],
      [post({ ...ok, ids: 'firstKill' }), 400],
      [post({ ...ok, ids: [1] }), 400],
      [post({ ...ok, ids: ['a b'] }), 400],
      [post({ ...ok, ids: ['x'.repeat(33)] }), 400],
      [post({ ...ok, ids: Array.from({ length: MAX_IDS + 1 }, () => 'a') }), 400],
      [post({ ...ok, more: 'x'.repeat(MAX_BODY) }), 413],
      [post(ok, { origin: 'https://elsewhere.example' }), 403],
      [new Request(`${URL_}/v1/sync`), 405],
      [new Request(`${URL_}/v1/stats`, { method: 'POST', body: '{}' }), 405],
      [new Request(`${URL_}/`), 404],
    ];
    for (const [request, status] of bad) expect((await call(request)).status).toBe(status);
    expect(deps.sync).not.toHaveBeenCalled();
    expect(deps.stats).not.toHaveBeenCalled();
  });

  it('reads no more of a body without a length than it allows', async () => {
    const { call } = make();
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        sent++;
        c.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const init = { method: 'POST', headers: { origin: GAME_ORIGIN }, body: endless, duplex: 'half' } as RequestInit;
    expect((await call(new Request(`${URL_}/v1/sync`, init))).status).toBe(413);
    expect(sent).toBeLessThan(10);
  });

  it('answers the browser asking first whether it may', async () => {
    const res = await make().call(new Request(`${URL_}/v1/sync`, { method: 'OPTIONS', headers: { origin: GAME_ORIGIN } }));
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toBe('POST');
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type');
  });

  it('answers the totals from memory for a while', async () => {
    let now = DAY;
    const { call, deps } = make({ now: () => now });
    const ask = () => call(new Request(`${URL_}/v1/stats`));
    expect((await ask()).headers.get('cache-control')).toContain('max-age');
    await ask();
    expect(deps.stats).toHaveBeenCalledTimes(1);
    now += STATS_MS;
    await ask();
    expect(deps.stats).toHaveBeenCalledTimes(2);
  });

  it('turns away who asks too often, and says to come back when the day is used up', async () => {
    const tooOften = make({ allow: async () => false });
    expect((await tooOften.call(post({ player: player(1), ids: [] }))).status).toBe(429);
    expect(tooOften.deps.sync).not.toHaveBeenCalled();
    expect((await make({ sync: async () => null }).call(post({ player: player(1), ids: [] }))).status).toBe(429);
    const broken = make({ stats: () => Promise.reject(new Error('Exceeded allowed rows written')) });
    const res = await broken.call(new Request(`${URL_}/v1/stats`));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('rows');
  });
});

describe('the Worker', () => {
  it('ties the address to the one object, with or without the per-minute limit', async () => {
    const { db, atomically } = memory();
    const storage = {
      sql: {
        exec: (query: string, ...values: (string | number | null)[]) => {
          const s = db.prepare(query);
          return { toArray: () => s.all(...values) as Record<string, unknown>[] };
        },
      },
      transactionSync: atomically,
    };
    const env = {} as Env;
    const object = new AchievementCounter({ storage }, env);
    const names: string[] = [];
    env.COUNTER = { getByName: (name) => (names.push(name), object) };
    const send = () =>
      worker.fetch(
        new Request('https://counter.example/v1/sync', {
          method: 'POST',
          headers: { origin: GAME_ORIGIN, 'cf-connecting-ip': '192.0.2.1' },
          body: JSON.stringify({ player: player(1), ids: ['reportIn'] }),
        }),
        env,
      );
    expect(await (await send()).json()).toMatchObject({ players: 1, counts: { reportIn: 1 } });
    const limit = vi.fn(async () => ({ success: false }));
    env.LIMITER = { limit };
    expect((await send()).status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: '192.0.2.1' });
    expect(new Set(names)).toEqual(new Set(['world']));
    // The address is nowhere in the storage.
    expect(JSON.stringify([db.prepare('SELECT * FROM players').all(), db.prepare('SELECT * FROM totals').all()])).not.toContain('192');
  });
});
