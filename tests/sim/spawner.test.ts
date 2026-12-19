import { describe, expect, it } from 'vitest';
import { BOSS_PHASE_SPAWN, DIFFICULTY, RUN, SURGE, type EnemyKind, type SpawnRow } from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import { SpawnDirector } from '../../src/sim/spawner';
import { difficultyAt } from '../../src/sim/difficulty';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

function aliveCount(run: Run): number {
  return run.enemies.filter((e) => e.alive).length;
}

describe('SpawnDirector', () => {
  it('keeps the first 10 seconds calm (at most 6 alive)', () => {
    const run = new Run({ seed: 1, aimMode: 'manual' });
    run.invulnerable = true;
    let peak = 0;
    for (let i = 0; i < Math.round(10 / DT); i++) {
      run.step(DT, IDLE);
      peak = Math.max(peak, aliveCount(run));
    }
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(6);
  });

  it('spawns out of view on walkable ground', () => {
    const run = new Run({ seed: 1, aimMode: 'manual' });
    run.invulnerable = true;
    const minDist = run.spawner.spawnRadius(run.view);
    const seen = new Set<number>();
    let checked = 0;
    for (let i = 0; i < Math.round(25 / DT); i++) {
      run.step(DT, IDLE);
      for (const e of run.enemies) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        checked++;
        expect(run.map.isWalkable(e.x, e.z)).toBe(true);
        expect(Math.hypot(e.x - run.player.x, e.z - run.player.z)).toBeGreaterThanOrEqual(minDist - 0.1);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it('rings the player with the curve\'s surge at 0:30', () => {
    const run = new Run({ seed: 1, aimMode: 'manual' });
    run.invulnerable = true;
    let surge: { count: number } | null = null;
    let createdThatStep = 0;
    while (run.time < SURGE.atSecond + 1 && !surge) {
      const before = run.nextEnemyId;
      run.step(DT, IDLE);
      const ev = run.drainEvents().find((e) => e.type === 'surge');
      if (ev?.type === 'surge') {
        surge = ev;
        createdThatStep = run.nextEnemyId - before;
      }
    }
    const wanted = Math.round(difficultyAt(SURGE.atSecond / 60).surge);
    expect(surge?.count).toBe(wanted);
    expect(createdThatStep).toBeGreaterThanOrEqual(wanted);
    expect(run.time).toBeGreaterThanOrEqual(SURGE.atSecond);
    expect(run.time).toBeLessThan(SURGE.atSecond + 2 * DT);
  });

  it('moves a zombie left far behind back in front of the player', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false });
    const w = run.spawnEnemy('walker', run.player.x + 120, run.player.z);
    const hp = w.hp;
    for (let i = 0; i < Math.round(1 / DT); i++) run.step(DT, IDLE);
    const d = Math.hypot(w.x - run.player.x, w.z - run.player.z);
    expect(d).toBeLessThan(run.spawner.relocateDistance(run.view));
    expect(d).toBeGreaterThanOrEqual(run.spawner.spawnRadius(run.view) - 0.1);
    expect(run.map.isWalkable(w.x, w.z)).toBe(true);
    expect(w.hp).toBe(hp);
  });

  it('is deterministic for a seed', () => {
    const a = new Run({ seed: 7, aimMode: 'auto' });
    const b = new Run({ seed: 7, aimMode: 'auto' });
    for (let i = 0; i < Math.round(20 / DT); i++) {
      a.step(DT, IDLE);
      b.step(DT, IDLE);
    }
    expect(a.enemies.map((e) => [e.kind, e.x, e.z, e.hp])).toEqual(b.enemies.map((e) => [e.kind, e.x, e.z, e.hp]));
    expect(a.player.hp).toBe(b.player.hp);
  });
});

describe('SpawnDirector: which zombie (0.8v)', () => {
  /** Kinds drawn from a row, many times over. */
  function draw(row: SpawnRow, n = 20000): Record<EnemyKind, number> {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false });
    const director = new SpawnDirector(new Rng(11));
    const out: Record<EnemyKind, number> = { walker: 0, spitter: 0, runner: 0, tank: 0, exploder: 0, boss: 0 };
    for (let i = 0; i < n; i++) out[director.pickKind(run, row)]++;
    return out;
  }

  it('draws each kind by its share of the row, walkers making up the rest', () => {
    const row = DIFFICULTY[9]!;
    const n = 20000;
    const got = draw(row, n);
    expect(got.spitter / n).toBeCloseTo(row.spitterShare, 1);
    expect(got.runner / n).toBeCloseTo(row.runnerShare, 1);
    expect(got.exploder / n).toBeCloseTo(row.exploderShare, 1);
    // No Tank is alive in this run, so every Tank drawn comes.
    expect(got.tank / n).toBeCloseTo(row.tankShare, 1);
    expect(got.tank).toBeGreaterThan(0);
    expect(got.boss).toBe(0);
    expect(got.walker).toBe(n - got.spitter - got.runner - got.exploder - got.tank);
  });

  it('sends no new zombie before its minute', () => {
    expect(draw(DIFFICULTY[3]!)).toMatchObject({ runner: 0, exploder: 0, tank: 0 });
    expect(draw(DIFFICULTY[4]!)).toMatchObject({ exploder: 0, tank: 0 });
    expect(draw(DIFFICULTY[5]!).tank).toBe(0);
  });

  it('sends no Tank while the Giant lives', () => {
    expect(draw(BOSS_PHASE_SPAWN).tank).toBe(0);
  });

  it('keeps the surges to walkers and spitters', () => {
    const run = new Run({ seed: 4, aimMode: 'manual' });
    run.invulnerable = true;
    run.debugSkipTo(8 * 60 + 29);
    const before = run.nextEnemyId;
    let surged = false;
    while (run.time < 8 * 60 + 31 && !surged) {
      run.step(DT, IDLE);
      surged = run.drainEvents().some((e) => e.type === 'surge');
    }
    expect(surged).toBe(true);
    const risen = run.enemies.filter((e) => e.id >= before && e.emerge > 0);
    expect(risen.length).toBeGreaterThan(0);
    for (const e of risen) expect(['walker', 'spitter']).toContain(e.kind);
  });
});
