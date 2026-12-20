/**
 * Aim turn speed (beta 1.0, Z2). A gun turns its aim onto a new target at its
 * own rate and fires only once the aim is on it. Eren: the pistol has no
 * penalty (the fastest), the rifle turns a little slower, the shotgun between
 * the two; "Bu dönme hızı biraz silahın büyüklüğü ve ağırlığı ile ilgili."
 */
import { describe, expect, it } from 'vitest';
import { AIM_TURN, CHEATS, PISTOL, RIFLE, RUN, SHOTGUN } from '../../src/config/balance';
import { headingOf } from '../../src/core/vec2';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { computeStats, initialLevels, NO_CHEAT } from '../../src/sim/stats';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

function autoRun(): Run {
  return new Run({ seed: 1, aimMode: 'auto', spawning: false, crates: false, chunks: chunksWith([]) });
}

/** Seconds until the first shot at a still zombie standing 5 m away at `heading` (the survivor starts facing south). */
function firstShotAfter(run: Run, heading: number): number {
  const p = run.player;
  const e = run.spawnEnemy('walker', p.x + Math.sin(heading) * 5, p.z + Math.cos(heading) * 5);
  e.speed = 0;
  e.hp = e.maxHp = 1e6;
  run.drainEvents();
  for (let i = 1; i <= 120; i++) {
    run.step(DT, IDLE);
    if (run.drainEvents().some((ev) => ev.type === 'shot')) return i * DT;
  }
  return Infinity;
}

describe('aim turn speed: the values', () => {
  it('turns the pistol fastest, the rifle slowest and the shotgun between them', () => {
    expect(PISTOL.turnFactor).toBe(1);
    expect(RIFLE.turnFactor).toBeLessThan(SHOTGUN.turnFactor);
    expect(SHOTGUN.turnFactor).toBeLessThan(PISTOL.turnFactor);
    const levels = { ...initialLevels(), rifle: 1, shotgun: 1 };
    expect(computeStats(levels, undefined, 'pistol').turnRate).toBeCloseTo(AIM_TURN.baseRate, 12);
    expect(computeStats(levels, undefined, 'rifle').turnRate).toBeCloseTo(AIM_TURN.baseRate * RIFLE.turnFactor, 12);
    expect(computeStats(levels, undefined, 'shotgun').turnRate).toBeCloseTo(AIM_TURN.baseRate * SHOTGUN.turnFactor, 12);
  });

  it('is raised or lowered by its cheat, never below a tenth of the gun’s rate', () => {
    const up = computeStats(initialLevels(), undefined, 'pistol', { ...NO_CHEAT, turnPct: 0.5 });
    expect(up.turnRate).toBeCloseTo(AIM_TURN.baseRate * 1.5, 12);
    const floor = computeStats(initialLevels(), undefined, 'pistol', { ...NO_CHEAT, turnPct: -5 });
    expect(floor.turnRate).toBeCloseTo(AIM_TURN.baseRate * CHEATS.minTurnFactor, 12);
  });
});

describe('aim turn speed: auto aim', () => {
  it('fires at once at a zombie straight ahead', () => {
    expect(firstShotAfter(autoRun(), Math.PI)).toBeLessThanOrEqual(DT * 2);
  });

  it('turns onto a zombie behind before firing, in about the time the angle takes at the gun’s rate', () => {
    for (const gun of ['pistol', 'rifle', 'shotgun'] as const) {
      const run = autoRun();
      if (gun !== 'pistol') run.applyUpgrade({ kind: 'weapon', id: gun, level: 1 });
      const rate = run.player.stats.turnRate;
      const t = firstShotAfter(run, 0);
      // Half a circle, less the tolerance the target's width allows.
      expect(t, gun).toBeGreaterThan((Math.PI - 0.3) / rate - DT);
      expect(t, gun).toBeLessThan(Math.PI / rate + 3 * DT);
    }
  });

  it('turns the body with the gun, never snapping onto the target', () => {
    const run = autoRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    const p = run.player;
    const e = run.spawnEnemy('walker', p.x, p.z + 5);
    e.speed = 0;
    const before = p.facing;
    run.step(DT, IDLE);
    const turned = Math.abs(((p.facing - before + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    expect(turned).toBeLessThanOrEqual(p.stats.turnRate * DT + 1e-9);
    expect(headingOf(p.aimX, p.aimZ)).toBeCloseTo(p.facing, 9);
  });
});

describe('aim turn speed: aiming by hand', () => {
  it('fires once the gun is within a few degrees of the stick, along where the gun points', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
    const fire: InputState = { move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, fire: true };
    let shotDir: number | null = null;
    for (let i = 0; i < 60 && shotDir === null; i++) {
      run.step(DT, fire);
      const s = run.drainEvents().find((e) => e.type === 'shot');
      if (s?.type === 'shot') shotDir = headingOf(s.dirX, s.dirZ);
    }
    expect(shotDir).not.toBeNull();
    expect(Math.abs(shotDir! - Math.PI / 2)).toBeLessThanOrEqual(AIM_TURN.manualTolerance + 1e-9);
  });
});
