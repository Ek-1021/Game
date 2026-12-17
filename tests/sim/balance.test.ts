/**
 * Balance soak [yavaş / slow: ~30 s]. A plain kiting bot (tests/sim/kiting-bot.ts)
 * plays full ten-minute runs at simulation speed. The bar from the plan: a
 * careful beginner must not die in the first three minutes.
 *
 * Measured when this was written (bot as in this commit):
 * - first 3 minutes: 47 of 48 seeds survive (1–24 and 101–124; seed 124
 *   dies at 2:30, chased into a dead-end street beyond the bot's 7 m look);
 * - full runs, seeds 1–12: 2 alive at 12:00 (fighting the boss), 10 dead
 *   between 3:36 and 9:35 (median ~7:30).
 * Seeds 1–4 run here: they were the first four tried, not picked to pass.
 */
import { describe, expect, it } from 'vitest';
import { RUN } from '../../src/config/balance';
import { Run } from '../../src/sim/run';
import { playWithBot } from './kiting-bot';

const SEEDS = [1, 2, 3, 4];
const MIN_SURVIVAL_SEC = 180;

describe('balance (slow)', () => {
  it('[yavaş] a kiting bot outlives the first three minutes in every seeded ten-minute run', () => {
    const results = SEEDS.map((seed) => playWithBot(seed, RUN.bossTimeSec, Run));
    for (const r of results) {
      expect(r.outcome === 'victory' || r.time >= MIN_SURVIVAL_SEC, `seed ${r.seed} died at ${r.time.toFixed(0)} s`).toBe(true);
    }
    // The runs are real: the bot levels up and kills on the way.
    for (const r of results) {
      expect(r.level).toBeGreaterThan(3);
      expect(r.kills).toBeGreaterThan(50);
    }
  }, 180_000);
});
