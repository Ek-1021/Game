/**
 * Magazine and reload (U5): every shot uses a round; at zero the weapon
 * reloads by itself for a fixed time, during which the survivor still walks
 * but does not fire. There is no ammo reserve: reloads never run out.
 */
import { describe, expect, it } from 'vitest';
import { PISTOL, RUN } from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: true };

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
}

/** Steps the run and returns every event of those steps. */
function play(run: Run, seconds: number, input: InputState): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

const count = (events: RunEvent[], type: RunEvent['type']) => events.filter((e) => e.type === type).length;

/** Seconds of holding fire that empties a full pistol magazine (the first shot is free). */
const emptySec = (PISTOL.magazine - 1) / PISTOL.fireRate + 0.05;

describe('pistol magazine values', () => {
  it('holds 17 rounds like a real Glock 17 and reloads in 1.4 s', () => {
    expect(PISTOL.magazine).toBe(17);
    expect(PISTOL.reloadSec).toBe(1.4);
  });

  it('are part of the stats, and attack speed upgrades leave the reload time alone', () => {
    const base = computeStats({ pistol: 1, rifle: 0, hp: 0, move: 0, attackSpeed: 0, damage: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0 });
    const fast = computeStats({ pistol: 10, rifle: 0, hp: 0, move: 0, attackSpeed: 10, damage: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0 });
    expect(base.magazine).toBe(PISTOL.magazine);
    expect(base.reloadSec).toBe(PISTOL.reloadSec);
    expect(fast.reloadSec).toBe(PISTOL.reloadSec);
    expect(fast.magazine).toBe(PISTOL.magazine);
  });
});

describe('firing through a magazine', () => {
  it('a run starts with a full magazine and no reload', () => {
    const run = openRun();
    expect(run.player.ammo).toBe(PISTOL.magazine);
    expect(run.player.reloadLeft).toBe(0);
  });

  it('every shot uses one round', () => {
    const run = openRun();
    const events = play(run, 2 / PISTOL.fireRate + 0.01, FIRE);
    expect(count(events, 'shot')).toBe(3);
    expect(run.player.ammo).toBe(PISTOL.magazine - 3);
  });

  it('fires exactly a magazine, then starts one reload', () => {
    const run = openRun();
    const events = play(run, emptySec, FIRE);
    expect(count(events, 'shot')).toBe(PISTOL.magazine);
    expect(run.player.ammo).toBe(0);
    const starts = events.filter((e) => e.type === 'reloadStart');
    expect(starts).toHaveLength(1);
    expect(starts[0]).toMatchObject({ type: 'reloadStart', sec: PISTOL.reloadSec });
    expect(run.player.reloadLeft).toBeGreaterThan(PISTOL.reloadSec - 0.1);
  });

  it('does not fire while reloading, even with the trigger held', () => {
    const run = openRun();
    play(run, emptySec, FIRE);
    const during = play(run, PISTOL.reloadSec - 0.1, FIRE);
    expect(count(during, 'shot')).toBe(0);
    expect(count(during, 'reloadEnd')).toBe(0);
  });

  it('is full again after the reload time and fires on', () => {
    const run = openRun();
    play(run, emptySec, FIRE);
    const idle: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: false };
    const reload = play(run, PISTOL.reloadSec + 0.05, idle);
    expect(count(reload, 'reloadEnd')).toBe(1);
    expect(run.player.ammo).toBe(PISTOL.magazine);
    expect(run.player.reloadLeft).toBe(0);
    const after = play(run, 0.05, FIRE);
    expect(count(after, 'shot')).toBe(1);
  });

  it('lets the survivor walk while reloading', () => {
    const run = openRun();
    play(run, emptySec, FIRE);
    const x0 = run.player.x;
    play(run, 0.5, { move: { x: 1, z: 0 }, aim: { x: 0, z: 1 }, fire: true });
    expect(run.player.reloadLeft).toBeGreaterThan(0);
    expect(run.player.x - x0).toBeGreaterThan(1);
  });

  it('never runs out: magazine after magazine', () => {
    const run = openRun();
    const cycle = emptySec + PISTOL.reloadSec + 0.1;
    const events = play(run, cycle * 3, FIRE);
    expect(count(events, 'reloadStart')).toBe(3);
    expect(count(events, 'reloadEnd')).toBeGreaterThanOrEqual(2);
    expect(count(events, 'shot')).toBeGreaterThanOrEqual(PISTOL.magazine * 3);
  });

  it('keeps a part-used magazine: there is no reload before it is empty', () => {
    const run = openRun();
    play(run, 2 / PISTOL.fireRate + 0.01, FIRE);
    const idle = play(run, 5, { move: { x: 0, z: 0 }, aim: null, fire: false });
    expect(count(idle, 'reloadStart')).toBe(0);
    expect(run.player.ammo).toBe(PISTOL.magazine - 3);
  });
});
