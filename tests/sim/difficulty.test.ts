/**
 * The difficulty curve (W4). Eren: the zombies get harder every minute, in
 * more ways as time goes on (health first, then numbers, then speed, then
 * damage), never in one sharp step, until the boss at 10:00 is the strongest.
 */
import { describe, expect, it } from 'vitest';
import { BOSS, DIFFICULTY, ENEMIES, RUN, type DifficultyRow } from '../../src/config/balance';
import { difficultyAt } from '../../src/sim/difficulty';

const KEYS: (keyof DifficultyRow)[] = ['hpMul', 'damageMul', 'speedMul', 'targetAlive', 'perSec', 'spitterShare', 'surge'];
const COUNT_KEYS: (keyof DifficultyRow)[] = ['targetAlive', 'perSec', 'spitterShare', 'surge'];
const row = (m: number) => DIFFICULTY[m]!;
const grows = (m: number, k: keyof DifficultyRow) => row(m + 1)[k] > row(m)[k];

describe('the difficulty table', () => {
  it('has a row for the start of each minute up to the boss, starting from the plain zombie', () => {
    expect(DIFFICULTY.length).toBe(RUN.bossTimeSec / 60 + 1);
    expect(row(0)).toMatchObject({ hpMul: 1, damageMul: 1, speedMul: 1 });
  });

  it('never gets easier in any way', () => {
    for (let m = 0; m + 1 < DIFFICULTY.length; m++) for (const k of KEYS) expect(row(m + 1)[k], `${k} ${m}→${m + 1}`).toBeGreaterThanOrEqual(row(m)[k]);
  });

  it('gets harder every minute', () => {
    for (let m = 0; m + 1 < DIFFICULTY.length; m++) expect(KEYS.some((k) => grows(m, k)), `minute ${m}`).toBe(true);
  });

  it("adds a way at a time as in Eren's example: health, then numbers, then speed, then damage", () => {
    // 0–1: health only.
    expect(grows(0, 'hpMul')).toBe(true);
    for (const k of [...COUNT_KEYS, 'speedMul', 'damageMul'] as const) expect(grows(0, k), k).toBe(false);
    // 1–2: numbers join; speed and damage still wait.
    expect(grows(1, 'hpMul') && grows(1, 'targetAlive') && grows(1, 'perSec') && grows(1, 'surge')).toBe(true);
    expect(grows(1, 'speedMul') || grows(1, 'damageMul')).toBe(false);
    // 2–3: speed joins; damage still waits.
    expect(grows(2, 'hpMul') && grows(2, 'targetAlive') && grows(2, 'speedMul')).toBe(true);
    expect(grows(2, 'damageMul')).toBe(false);
    // 3–4 and on: all of them rise.
    for (let m = 3; m + 1 < DIFFICULTY.length; m++) {
      for (const k of ['hpMul', 'damageMul', 'speedMul', 'targetAlive', 'perSec', 'surge'] as const) expect(grows(m, k), `${k} ${m}`).toBe(true);
    }
  });

  it('keeps every zombie slower than the survivor, so it can still be outrun', async () => {
    const { PLAYER } = await import('../../src/config/balance');
    for (const def of Object.values(ENEMIES)) {
      if (!def.scalesWithTime) continue;
      expect(def.speed * row(DIFFICULTY.length - 1).speedMul * (1 + def.speedJitter)).toBeLessThan(PLAYER.moveSpeed);
    }
  });

  it('leaves the boss the strongest zombie in health and damage at 10:00', () => {
    const end = row(DIFFICULTY.length - 1);
    for (const def of Object.values(ENEMIES)) {
      if (!def.scalesWithTime) continue;
      expect(def.hp * end.hpMul).toBeLessThan(BOSS.hp);
      expect(def.damage * end.damageMul).toBeLessThan(BOSS.damage);
    }
  });
});

describe('difficultyAt', () => {
  it('is the table row at each minute mark', () => {
    for (let m = 0; m < DIFFICULTY.length; m++) for (const k of KEYS) expect(difficultyAt(m)[k]).toBeCloseTo(row(m)[k], 12);
  });

  it('moves smoothly through a minute: no step at a minute mark', () => {
    for (let m = 1; m < DIFFICULTY.length; m++) {
      const before = difficultyAt(m - 1e-6);
      const after = difficultyAt(m + 1e-6);
      for (const k of KEYS) expect(Math.abs(after[k] - before[k]), `${k} at ${m}`).toBeLessThan(1e-3);
    }
    const half = difficultyAt(4.5);
    expect(half.hpMul).toBeCloseTo((row(4).hpMul + row(5).hpMul) / 2, 12);
  });

  it('holds at the last row after 10:00 and at the first before 0:00', () => {
    expect(difficultyAt(25)).toEqual(row(DIFFICULTY.length - 1));
    expect(difficultyAt(-1)).toEqual(row(0));
  });
});
