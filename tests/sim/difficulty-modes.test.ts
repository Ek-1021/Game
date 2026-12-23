/**
 * The run's difficulty (Y6): Easy, Normal, Hard and Nightmare, picked before
 * the run and in force from its start to its end, on top of the time curve.
 * Eren: "Bunlar ise oyunun süresiyle artan o zorluktan bağımsız olarak ta
 * başlangıçtan beri arttırılmış zorluklar ... can, hasar, saldırı hızı,
 * hareket hızı gibi pek çok istatistiklerinin geliştirildiği bir şey olsun."
 */
import { describe, expect, it } from 'vitest';
import { BOSS_PHASE_SPAWN, DIFFICULTY, DIFFICULTY_IDS, DIFFICULTY_MODES, ENEMIES, ENEMY_KINDS, PLAYER, type DifficultyId } from '../../src/config/balance';
import { difficultyAt } from '../../src/sim/difficulty';
import { Run } from '../../src/sim/run';
import { AT, chunksWith } from './prop-scene';

function runAt(difficulty: DifficultyId, minutes = 0): Run {
  const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]), difficulty });
  run.time = minutes * 60;
  return run;
}

describe('the four difficulties', () => {
  it('go from easier to harder in every value, Normal changing nothing', () => {
    expect(DIFFICULTY_IDS).toEqual(['easy', 'normal', 'hard', 'nightmare']);
    expect(DIFFICULTY_MODES.normal).toEqual({ hp: 1, damage: 1, attackSpeed: 1, speed: 1, count: 1 });
    for (const key of ['hp', 'damage', 'attackSpeed', 'speed', 'count'] as const) {
      const v = DIFFICULTY_IDS.map((id) => DIFFICULTY_MODES[id][key]);
      for (let i = 1; i < v.length; i++) expect(v[i]!, key).toBeGreaterThan(v[i - 1]!);
    }
  });

  it('a run is Normal by day unless told otherwise', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    expect(run.difficulty).toBe('normal');
    expect(run.timeOfDay).toBe('day');
  });

  it('give every zombie its health, damage and attack speed, on top of the curve', () => {
    for (const id of DIFFICULTY_IDS) {
      const m = DIFFICULTY_MODES[id];
      for (const kind of ENEMY_KINDS) {
        const run = runAt(id, 6);
        const e = run.spawnEnemy(kind, AT.x + 30, AT.z);
        const d = ENEMIES[kind].scalesWithTime ? difficultyAt(6) : null;
        expect(e.maxHp, `${id} ${kind}`).toBeCloseTo(ENEMIES[kind].hp * (d?.hpMul ?? 1) * m.hp, 9);
        expect(e.damage, `${id} ${kind}`).toBeCloseTo(ENEMIES[kind].damage * (d?.damageMul ?? 1) * m.damage, 9);
        expect(e.attackRate, `${id} ${kind}`).toBe(m.attackSpeed);
      }
    }
  });

  it('speed up only the zombies whose speed follows the curve: the Runner, the Tank and the Giant keep theirs', () => {
    const run = runAt('nightmare', 0);
    for (const kind of ENEMY_KINDS) {
      const def = ENEMIES[kind];
      const e = run.spawnEnemy(kind, AT.x + 30, AT.z);
      const base = def.speed;
      const jitter = def.speedJitter;
      const mul = def.speedScales ? DIFFICULTY_MODES.nightmare.speed : 1;
      expect(e.speed, kind).toBeGreaterThanOrEqual(base * mul * (1 - jitter) - 1e-9);
      expect(e.speed, kind).toBeLessThanOrEqual(base * mul * (1 + jitter) + 1e-9);
    }
  });

  it('even at Nightmare, at the curve’s top, no zombie but the Runner outruns the soldier', () => {
    const top = DIFFICULTY[DIFFICULTY.length - 1]!;
    for (const kind of ENEMY_KINDS) {
      if (kind === 'runner') continue;
      const def = ENEMIES[kind];
      const fastest = def.speed * (1 + def.speedJitter) * (def.speedScales ? top.speedMul * DIFFICULTY_MODES.nightmare.speed : 1);
      expect(fastest, kind).toBeLessThan(PLAYER.moveSpeed);
    }
  });

  it('keep the Giant the strongest in health and blows, at every difficulty', () => {
    for (const id of DIFFICULTY_IDS) {
      const run = runAt(id, 10);
      const boss = run.spawnEnemy('boss', AT.x + 30, AT.z);
      for (const kind of ENEMY_KINDS) {
        if (kind === 'boss') continue;
        const e = run.spawnEnemy(kind, AT.x - 30, AT.z);
        expect(e.maxHp, `${id} ${kind}`).toBeLessThan(boss.maxHp);
        if (kind !== 'exploder') expect(e.damage, `${id} ${kind}`).toBeLessThan(boss.damage);
      }
    }
  });

  it('keep more zombies alive, coming faster, in bigger waves, the harder it is', () => {
    for (const id of DIFFICULTY_IDS) {
      const m = DIFFICULTY_MODES[id];
      const run = runAt(id, 4);
      const row = run.spawner.row(run);
      const d = difficultyAt(4);
      expect(row.targetAlive, id).toBe(Math.round(d.targetAlive * m.count));
      expect(row.perSec, id).toBeCloseTo(d.perSec * m.count, 9);
      // The shares of each kind stay the curve's.
      expect(row.runnerShare, id).toBeCloseTo(d.runnerShare, 9);
    }
    // While the Giant lives too.
    const run = runAt('hard', 10);
    run.boss = run.spawnEnemy('boss', AT.x + 30, AT.z);
    expect(run.spawner.row(run).targetAlive).toBe(Math.round(BOSS_PHASE_SPAWN.targetAlive * DIFFICULTY_MODES.hard.count));
  });

  it('a zombie at Hard winds up faster: its attack clock runs at the difficulty’s attack speed', () => {
    const run = runAt('hard', 0);
    const w = run.spawnEnemy('walker', AT.x + 30, AT.z);
    expect(w.attackRate).toBe(DIFFICULTY_MODES.hard.attackSpeed);
  });
});
