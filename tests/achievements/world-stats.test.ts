import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AchievementStore, noLifetime } from '../../src/achievements/store';
import type { AchievementId } from '../../src/achievements/definitions';
import {
  COUNTER_URL,
  counterFor,
  FRESH_MS,
  GATHER_MS,
  LIVE_HOST,
  MIN_PLAYERS,
  PLAYER_KEY,
  RETRY_MS,
  WorldStats,
  type WorldDeps,
} from '../../src/achievements/world-stats';
import { memoryStorage } from './memory-storage';

const URL_ = 'https://counter.example';
const START = 1_800_000_000_000;

beforeEach(() => void vi.useFakeTimers({ now: START }));
afterEach(() => void vi.useRealTimers());

interface Sent {
  path: string;
  player?: string;
  ids?: string[];
}

/** A game with a counter behind it: `answer` is what the counter says, or null while it cannot be reached. */
function game(over: Partial<WorldDeps> = {}, storage = memoryStorage()) {
  const sent: Sent[] = [];
  const counter = { answer: { players: 40, counts: { firstKill: 30, crate: 0, all: 0 } } as unknown, online: true, status: 200 };
  const store = new AchievementStore(storage);
  const world = new WorldStats(store, {
    url: URL_,
    storage,
    online: () => counter.online,
    now: () => Date.now(),
    fetch: async (url, init) => {
      const body = init.body ? (JSON.parse(String(init.body)) as { player: string; ids: string[] }) : {};
      sent.push({ path: url.slice(URL_.length), ...body });
      if (counter.answer === null) throw new TypeError('Failed to fetch');
      return { ok: counter.status === 200, status: counter.status, json: async () => counter.answer };
    },
    ...over,
  });
  const earn = (...ids: AchievementId[]): void => store.add({ unlocked: Object.fromEntries(ids.map((id) => [id, 1])), lifetime: noLifetime() });
  return { world, store, storage, sent, counter, earn };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('who is counted', () => {
  it('only the published game, played by a person, and only once there is a counter', () => {
    expect(counterFor(LIVE_HOST, {}, URL_)).toBe(URL_);
    expect(counterFor(LIVE_HOST, { webdriver: true }, URL_)).toBeNull();
    for (const host of ['localhost', '127.0.0.1', '', 'someone-else.github.io']) expect(counterFor(host, {}, URL_)).toBeNull();
    expect(counterFor(LIVE_HOST, {}, null)).toBeNull();
    expect(COUNTER_URL === null || /^https:\/\/[^/]+$/.test(COUNTER_URL)).toBe(true);
  });

  it('without a counter nothing is asked, kept back or shown', async () => {
    const g = game({ url: null });
    g.world.refresh();
    g.earn('firstKill');
    g.world.reconnected();
    await wait(FRESH_MS);
    expect(g.sent).toEqual([]);
    expect([g.world.active, g.world.share('firstKill'), g.world.source]).toEqual([false, null, null]);
  });
});

describe('talking to the counter', () => {
  it('counts the player on the first visit, then only asks, and no more than once an hour', async () => {
    const g = game();
    g.world.refresh();
    await wait(0);
    expect(g.sent).toEqual([{ path: '/v1/sync', player: expect.stringMatching(/^[0-9a-f]{32}$/), ids: [] }]);
    expect(g.world.share('firstKill')).toBe(0.75);
    expect(g.world.source).toEqual({ players: 40, at: START });
    g.world.refresh();
    await wait(FRESH_MS - 1);
    expect(g.sent).toHaveLength(1);
    await wait(1);
    g.world.refresh();
    await wait(0);
    expect(g.sent[1]).toEqual({ path: '/v1/stats' });
  });

  it('sends what is earned, together, once, under the same number at the next visit too', async () => {
    const g = game();
    g.world.refresh();
    await wait(0);
    g.earn('firstKill');
    await wait(GATHER_MS - 1);
    g.earn('crate');
    await wait(GATHER_MS);
    expect(g.sent).toHaveLength(2);
    expect(g.sent[1]).toEqual({ path: '/v1/sync', player: g.sent[0]!.player, ids: ['firstKill', 'crate'] });
    const next = game({}, g.storage);
    next.world.refresh();
    await wait(0);
    expect(next.sent).toEqual([]);
    next.earn('all');
    await wait(GATHER_MS);
    expect(next.sent).toEqual([{ path: '/v1/sync', player: g.sent[0]!.player, ids: ['all'] }]);
  });

  it('a reset neither forgets the player nor sends anything twice', async () => {
    const g = game();
    g.earn('firstKill');
    g.world.refresh();
    await wait(0);
    g.store.reset();
    g.earn('firstKill');
    await wait(GATHER_MS);
    expect(g.sent).toHaveLength(1);
    expect(JSON.parse(g.storage.map.get(PLAYER_KEY)!)).toMatchObject({ player: g.sent[0]!.player, sent: ['firstKill'] });
  });

  it('what is earned offline waits for the connection, a reset in between or not', async () => {
    const g = game();
    g.counter.online = false;
    g.world.refresh();
    g.earn('firstKill');
    await wait(GATHER_MS);
    g.store.reset();
    expect(g.sent).toEqual([]);
    g.counter.online = true;
    g.world.reconnected();
    await wait(0);
    expect(g.sent).toMatchObject([{ path: '/v1/sync', ids: ['firstKill'] }]);
  });

  it('after a failure it waits longer each time, with the same number and nothing lost', async () => {
    const g = game();
    g.counter.answer = null;
    g.earn('firstKill');
    await wait(GATHER_MS);
    expect(g.sent).toHaveLength(1);
    let tries = 1;
    for (const ms of [...RETRY_MS, RETRY_MS.at(-1)!]) {
      g.world.refresh();
      await wait(ms - 1);
      expect(g.sent).toHaveLength(tries);
      await wait(1);
      expect(g.sent).toHaveLength(++tries);
    }
    expect(new Set(g.sent.map((s) => s.player)).size).toBe(1);
    g.counter.answer = { players: 12, counts: { firstKill: 12 } };
    await wait(RETRY_MS.at(-1)!);
    expect(g.world.share('firstKill')).toBe(1);
  });

  it('an answer that is not the counter\u2019s changes nothing', async () => {
    const g = game();
    for (const answer of ['<html>', null, 5, { players: -1, counts: {} }, { players: 1.5, counts: {} }, { players: 50 }]) {
      g.counter.answer = answer;
      g.world.reconnected();
      await wait(0);
      expect(g.world.source).toBeNull();
    }
    g.counter.answer = { players: 40, counts: {} };
    g.counter.status = 503;
    g.world.reconnected();
    await wait(0);
    expect(g.world.source).toBeNull();
  });

  it('an achievement the counter does not know yet is offered again on the next visit, not over and over', async () => {
    const g = game();
    g.earn('firstKill', 'statue');
    g.world.refresh();
    await wait(60_000);
    expect(g.sent).toHaveLength(1);
    const next = game({}, g.storage);
    next.world.refresh();
    await wait(60_000);
    expect(next.sent).toMatchObject([{ path: '/v1/sync', ids: ['statue'] }]);
  });

  it('a player whose number cannot be kept is not counted, but sees the numbers', async () => {
    const g = game({ storage: null });
    g.earn('firstKill');
    g.world.refresh();
    await wait(60_000);
    expect(g.sent.every((s) => s.path === '/v1/stats')).toBe(true);
    expect(g.world.share('firstKill')).toBe(0.75);
  });
});

describe('what is shown', () => {
  it('nothing under a handful of players, and nothing for one the counter does not name', async () => {
    const g = game();
    g.counter.answer = { players: MIN_PLAYERS - 1, counts: { firstKill: 3 } };
    g.world.refresh();
    await wait(0);
    expect([g.world.share('firstKill'), g.world.source]).toEqual([null, null]);
    g.counter.answer = { players: MIN_PLAYERS, counts: { firstKill: 3 } };
    await wait(FRESH_MS);
    g.world.refresh();
    await wait(0);
    expect([g.world.share('firstKill'), g.world.share('crate')]).toEqual([0.3, null]);
  });

  it('the last numbers known, with their day, while the counter cannot be reached', async () => {
    const g = game();
    g.world.refresh();
    await wait(0);
    await wait(3 * FRESH_MS);
    const next = game({}, g.storage);
    next.counter.online = false;
    next.world.refresh();
    await wait(0);
    expect(next.world.source).toEqual({ players: 40, at: START });
    expect(next.world.share('firstKill')).toBe(0.75);
  });

  it('tells who listens when newer numbers come, until it is disposed of', async () => {
    const g = game();
    const seen = vi.fn();
    g.world.subscribe(seen);
    g.world.refresh();
    await wait(0);
    expect(seen).toHaveBeenCalledTimes(1);
    g.world.dispose();
    g.earn('crate');
    await wait(FRESH_MS);
    expect(g.sent).toHaveLength(1);
  });
});
