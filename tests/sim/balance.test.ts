/**
 * Balance soak [yavaş / slow: ~60 s]. A plain kiting bot (tests/sim/kiting-bot.ts)
 * plays seeded runs at simulation speed. The bar from the plan: a careful
 * beginner must not die in the first three minutes.
 *
 * Measured when this was written (exact prop collision, bot judging the street
 * by the shapes the body collides with):
 * - first 3 minutes, seeds 1–24 and 101–124: 46 of 48 survive. Seed 4 dies at
 *   2:40, chased into an alley that two dumpsters narrow; seed 122 at 2:43.
 *   At 3:00 the survivors are at level 1–5 (median 3) with 68–117 kills.
 * - full runs, seeds 1–16: mean death at 7:38, none before 2:40.
 * Before exact collision (cell grid) the same 48 seeds gave 47 survivors and
 * the same spread of levels and kills; seeds 1–16 died at 6:56 on average.
 *
 * One seed's fate is chaotic: any change to the world reshuffles which runs
 * end early. So the bar is a rate over many seeds, with room for one more
 * early death than measured, not a fixed list of seeds that must live.
 */
import { describe, expect, it } from 'vitest';
import { Run } from '../../src/sim/run';
import { playWithBot } from './kiting-bot';

const SEEDS = [...Array.from({ length: 24 }, (_, i) => i + 1), ...Array.from({ length: 24 }, (_, i) => i + 101)];
const MIN_SURVIVAL_SEC = 180;
/** At most this many of the 48 runs may end before three minutes. */
const MAX_EARLY_DEATHS = 3;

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
