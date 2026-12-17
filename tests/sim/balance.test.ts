/**
 * Balance soak [yavaş / slow: ~60 s]. A plain kiting bot (tests/sim/kiting-bot.ts)
 * plays seeded runs at simulation speed. The bar from the plan: a careful
 * beginner must not die in the first three minutes.
 *
 * One seed's fate is chaotic: any change to the world (a collision shape, an
 * orb's path) makes runs drift apart after a few seconds and reshuffles which
 * ones end early. Measured early-death rates, bot as in this commit:
 * - exact collision, orbs bouncing (T3): 14 of 240 seeds (5.8%); here,
 *   seeds 1–24 and 101–124, 43 of 48 survive, at 3:00 on level 1–4
 *   (median 3) with 72–119 kills. Full runs, seeds 1–16: mean death 6:38.
 * - exact collision, orbs not yet colliding (T1): 12 of the same 240 (5.0%).
 * - cell-grid collision (before T1): 5 of 144 (3.5%).
 * (The 240: 1–24, 101–124, 201–296, 301–396.)
 *
 * So the bar is a rate over 48 seeds: at most 6 early deaths. At the measured
 * ~5% that fails about once in a hundred unrelated changes; if the first
 * minutes became three times as deadly (15%) it fails more often than not.
 * The plan's first version (all of seeds 1–4 survive) failed about one change
 * in five at this rate and caught a tripled rate only half the time.
 */
import { describe, expect, it } from 'vitest';
import { Run } from '../../src/sim/run';
import { playWithBot } from './kiting-bot';

const SEEDS = [...Array.from({ length: 24 }, (_, i) => i + 1), ...Array.from({ length: 24 }, (_, i) => i + 101)];
const MIN_SURVIVAL_SEC = 180;
/** At most this many of the 48 runs may end before three minutes. */
const MAX_EARLY_DEATHS = 6;

describe('balance (slow)', () => {
  it('[yavaş] a kiting bot outlives the first three minutes in nearly every seeded run', () => {
    const results = SEEDS.map((seed) => playWithBot(seed, MIN_SURVIVAL_SEC, Run));
    const early = results.filter((r) => r.outcome === 'defeat');
    expect(early.length, `died early: ${early.map((r) => `seed ${r.seed} at ${r.time.toFixed(0)} s`).join(', ')}`).toBeLessThanOrEqual(MAX_EARLY_DEATHS);
    // The runs are real: the bot levels up and kills on the way.
    const alive = results.filter((r) => r.outcome !== 'defeat');
    const levels = alive.map((r) => r.level).sort((a, b) => a - b);
    expect(levels[Math.floor(levels.length / 2)]).toBeGreaterThanOrEqual(3);
    for (const r of alive) expect(r.kills, `seed ${r.seed}`).toBeGreaterThan(50);
  }, 180_000);
});
