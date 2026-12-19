/**
 * The difficulty curve (W4). Eren: the zombies get harder every minute, in
 * more ways as time goes on (health first, then numbers, then speed, then
 * damage), never in one sharp step, until the boss at 10:00 is the strongest.
 */
import { describe, expect, it } from 'vitest';
import { BOSS, DIFFICULTY, ENEMIES, RUN, type DifficultyRow } from '../../src/config/balance';
import { difficultyAt } from '../../src/sim/difficulty';

const KEYS: (keyof DifficultyRow)[] = [
  'hpMul',
  'damageMul',
  'speedMul',
  'targetAlive',
  'perSec',
  'spitterShare',
  'runnerShare',
  'exploderShare',
  'tankShare',
  'surge',
];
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

  it('keeps every zombie but the Runner slower than the survivor, so it can still be outrun', async () => {
    const { PLAYER } = await import('../../src/config/balance');
    for (const [kind, def] of Object.entries(ENEMIES)) {
      if (kind === 'runner') continue;
      const mul = def.scalesWithTime && def.speedScales ? row(DIFFICULTY.length - 1).speedMul : 1;
      expect(def.speed * mul * (1 + def.speedJitter), kind).toBeLessThan(PLAYER.moveSpeed);
    }
  });

  it('makes the Runner faster than the survivor can ever run, even with move speed at its top level (X4)', async () => {
    const { PLAYER, PASSIVES, MAX_UPGRADE_LEVEL, RUNNER } = await import('../../src/config/balance');
    const fastestSurvivor = PLAYER.moveSpeed * (1 + PASSIVES.movePct * MAX_UPGRADE_LEVEL);
    expect(RUNNER.speed * (1 - RUNNER.speedJitter)).toBeGreaterThan(fastestSurvivor);
    // At its top already: its speed does not follow the curve (ruling X-5).
    expect(RUNNER.speedScales).toBe(false);
  });

  it('leaves the boss the strongest zombie in health and in blows at 10:00', () => {
    const end = row(DIFFICULTY.length - 1);
    for (const [kind, def] of Object.entries(ENEMIES)) {
      if (kind === 'boss') continue;
      const hpMul = def.scalesWithTime ? end.hpMul : 1;
      const damageMul = def.scalesWithTime ? end.damageMul : 1;
      expect(def.hp * hpMul, kind).toBeLessThan(BOSS.hp);
      // The Exploder's damage is its one blast, not a blow (tests/sim/exploder.test.ts).
      if (kind !== 'exploder') expect(def.damage * damageMul, kind).toBeLessThan(BOSS.damage);
    }
  });

  it('brings the new zombies in one at a time: Runners in minute 3, Exploders in minute 4, Tanks in minute 5', () => {
    const first = (k: 'runnerShare' | 'exploderShare' | 'tankShare') => DIFFICULTY.findIndex((r) => r[k] > 0);
    // The share is 0 at the start of the minute before and rises through it.
    expect(first('runnerShare')).toBe(4);
    expect(first('exploderShare')).toBe(5);
    expect(first('tankShare')).toBe(6);
    for (const r of DIFFICULTY) expect(r.spitterShare + r.runnerShare + r.exploderShare + r.tankShare).toBeLessThan(1);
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
