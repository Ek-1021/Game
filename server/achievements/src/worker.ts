/// <reference path="./cloudflare.d.ts" />
/**
 * The achievement counter on Cloudflare: a Worker that answers the game
 * (./api.ts) and the one Durable Object that keeps the numbers (./counter.ts).
 */
import { DurableObject, type DurableObjectState } from 'cloudflare:workers';
import { ACHIEVEMENT_IDS } from '../../../src/achievements/definitions';
import { api } from './api';
import { Counter, type Numbers } from './counter';

export interface Env {
  COUNTER: { getByName(name: string): Pick<AchievementCounter, 'sync' | 'stats'> };
  /** Optional: without it only the day's limit on new players holds. */
  LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

export class AchievementCounter extends DurableObject<Env> {
  private readonly counter: Counter;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { storage } = ctx;
    this.counter = new Counter(
      {
        exec: (query, ...values) => storage.sql.exec(query, ...values).toArray(),
        atomically: (fn) => storage.transactionSync(fn),
      },
      ACHIEVEMENT_IDS,
    );
  }

  async sync(player: string, ids: string[]): Promise<Numbers | null> {
    return this.counter.sync(player, ids, Date.now());
  }

  async stats(): Promise<Numbers> {
    return this.counter.numbers();
  }
}

let answer: ReturnType<typeof api> | null = null;

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    answer ??= api({
      sync: (player, ids) => env.COUNTER.getByName('world').sync(player, ids),
      stats: () => env.COUNTER.getByName('world').stats(),
      allow: async (address) => !env.LIMITER || (await env.LIMITER.limit({ key: address })).success,
      now: Date.now,
    });
    return answer(request);
  },
};
