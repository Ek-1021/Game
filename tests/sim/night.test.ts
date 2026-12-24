/**
 * The night (Y7): orbs give 30% more XP; the soldier sees a cone ahead and the
 * rest is dark. With auto aim the gun fires only at what he sees; with
 * nothing in sight he scans slowly left and right, and a hit from out of
 * sight turns him toward it, fast but never in a blink.
 */
import { describe, expect, it } from 'vitest';
import { NIGHT, PASSIVES, RUN } from '../../src/config/balance';
import { angleDelta, headingOf } from '../../src/core/vec2';
import type { InputState } from '../../src/sim/input';
import { canSee, CONE_HALF } from '../../src/sim/night';
import { updateOrbs } from '../../src/sim/pickup-sim';
import { hurtPlayer } from '../../src/sim/player-sim';
import { Run } from '../../src/sim/run';
import { shownStatKeys, statBreakdown } from '../../src/sim/stat-breakdown';
import { initialLevels, NO_CHEAT, NO_SUPPLY } from '../../src/sim/stats';
import { AT, chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

function runAt(timeOfDay: 'day' | 'night', aimMode: 'auto' | 'manual' = 'auto'): Run {
  const run = new Run({ seed: 1, aimMode, spawning: false, crates: false, chunks: chunksWith([]), timeOfDay });
  run.player.x = run.player.prevX = AT.x;
  run.player.z = run.player.prevZ = AT.z;
  return run;
}

/** A point `d` metres from the soldier at `angle` radians off the way he faces. */
function at(run: Run, angle: number, d: number): { x: number; z: number } {
  const h = run.player.facing + angle;
  return { x: run.player.x + Math.sin(h) * d, z: run.player.z + Math.cos(h) * d };
}

describe('what the soldier sees', () => {
  it('everything by day', () => {
    const run = runAt('day');
    const behind = at(run, Math.PI, 20);
    expect(canSee(run, behind.x, behind.z)).toBe(true);
  });

  it('at night: the cone ahead to its reach, and anything close enough to be felt', () => {
    const run = runAt('night');
    expect(CONE_HALF).toBeCloseTo((NIGHT.coneDeg / 2) * (Math.PI / 180), 10);
    const ahead = at(run, 0, NIGHT.coneRange - 0.5);
    const edgeIn = at(run, CONE_HALF - 0.05, 8);
    const edgeOut = at(run, CONE_HALF + 0.05, 8);
    const tooFar = at(run, 0, NIGHT.coneRange + 0.5);
    const behindNear = at(run, Math.PI, NIGHT.senseRadius - 0.2);
    const behindFar = at(run, Math.PI, NIGHT.senseRadius + 0.5);
    expect(canSee(run, ahead.x, ahead.z)).toBe(true);
    expect(canSee(run, edgeIn.x, edgeIn.z)).toBe(true);
    expect(canSee(run, edgeOut.x, edgeOut.z)).toBe(false);
    expect(canSee(run, tooFar.x, tooFar.z)).toBe(false);
    expect(canSee(run, behindNear.x, behindNear.z)).toBe(true);
    expect(canSee(run, behindFar.x, behindFar.z)).toBe(false);
  });
});

describe('auto aim at night', () => {
  it('fires at a zombie in the cone, never at one in the dark behind', () => {
    const run = runAt('night');
    const behind = at(run, Math.PI, 6);
    run.spawnEnemy('walker', behind.x, behind.z);
    run.step(DT, IDLE);
    expect(run.target).toBeNull();
    expect(run.player.aiming).toBe(false);
    const ahead = at(run, 0, 8);
    const seen = run.spawnEnemy('walker', ahead.x, ahead.z);
    run.step(DT, IDLE);
    expect(run.target).toBe(seen);
  });

  it('scans slowly left and right round the way he walked when nothing is in sight', () => {
    const run = runAt('night');
    const base = run.player.facing;
    const seen: number[] = [];
    let fastest = 0;
    let last = run.player.facing;
    for (let i = 0; i < 6 / DT; i++) {
      run.step(DT, IDLE);
      const f = run.player.facing;
      fastest = Math.max(fastest, Math.abs(angleDelta(last, f)) / DT);
      last = f;
      seen.push(angleDelta(base, f));
    }
    const half = (NIGHT.scanHalfDeg * Math.PI) / 180;
    expect(Math.max(...seen)).toBeCloseTo(half, 2);
    expect(Math.min(...seen)).toBeCloseTo(-half, 2);
    expect(fastest).toBeLessThanOrEqual(NIGHT.scanRate + 1e-6);
  });

  it('turns toward a hit from out of sight, fast but not in a blink, and fires once the attacker is seen', () => {
    const run = runAt('night');
    const from = at(run, Math.PI, 3);
    const w = run.spawnEnemy('walker', from.x, from.z);
    const before = run.player.facing;
    expect(hurtPlayer(run, 5, w.x, w.z, 'melee')).toBe(true);
    run.step(DT, IDLE);
    const turned = Math.abs(angleDelta(before, run.player.facing));
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeLessThanOrEqual(NIGHT.hurtTurnRate * DT + 1e-6);
    for (let i = 0; i < 1 / DT && run.target !== w; i++) run.step(DT, IDLE);
    expect(run.target).toBe(w);
  });

  it('by day the body turns the way it walks, as ever', () => {
    const run = runAt('day');
    run.step(DT, { move: { x: 1, z: 0 }, aim: null, fire: false });
    expect(run.player.facing).toBeCloseTo(headingOf(1, 0), 6);
  });

  it('with manual aim at night the cone follows the aim, or the walk, as the body does', () => {
    const run = runAt('night', 'manual');
    run.step(DT, { move: { x: 0, z: -1 }, aim: null, fire: false });
    expect(run.player.facing).toBeCloseTo(headingOf(0, -1), 6);
    // Aiming, the body turns with the gun, at the gun's turn rate (Z2): a quarter circle takes a moment.
    for (let i = 0; i < Math.round(0.3 / DT); i++) run.step(DT, { move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, fire: false });
    expect(run.player.facing).toBeCloseTo(headingOf(1, 0), 6);
  });
});

describe('the night’s XP', () => {
  it('gives each orb 30% more XP, summed with XP Gain', () => {
    const night = runAt('night');
    expect(night.player.stats.xpGain).toBeCloseTo(1 + NIGHT.xpBonusPct, 10);
    for (let l = 0; l < 5; l++) night.applyUpgrade({ kind: 'upgrade', id: 'xpGain', from: l, to: l + 1 });
    expect(night.player.stats.xpGain).toBeCloseTo(1 + NIGHT.xpBonusPct + 5 * PASSIVES.xpGainPct, 10);
    const p = night.player;
    const xp0 = p.xp.xp;
    night.orbs.push({ id: night.nextOrbId++, x: p.x, z: p.z, prevX: p.x, prevZ: p.z, value: 2, vx: 0, vz: 0, magnet: true, vacuum: false, alive: true, age: 0 });
    updateOrbs(night, DT);
    expect(p.xp.xp - xp0).toBeCloseTo(2 * (1 + NIGHT.xpBonusPct + 5 * PASSIVES.xpGainPct), 10);
    expect(runAt('day').player.stats.xpGain).toBe(1);
  });

  it('shows on the stats screen as a source of its own', () => {
    const b = statBreakdown(initialLevels(), NO_SUPPLY, 'pistol', NO_CHEAT, true);
    expect(b.xpGain.sources).toEqual([{ id: 'night', level: 0, amount: NIGHT.xpBonusPct }]);
    expect(shownStatKeys(initialLevels(), 'pistol', b)).toContain('xpGain');
  });
});
