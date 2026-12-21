/**
 * The three new zombies of 0.8v: the Runner (X4), the Tank (X5) and the
 * Exploder (X6), as Eren described them. Their rules only; the spawner's
 * part is in spawner.test.ts and the difficulty curve's in difficulty.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  BOSS,
  DIFFICULTY,
  EXPLODER,
  EXPLODER_BLAST,
  PLAYER,
  RIFLE,
  RUN,
  RUNNER,
  SIM,
  TANK,
  TANK_SLAM,
  WALKER,
  XP_VALUE,
  type EnemyKind,
} from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { updateBullets } from '../../src/sim/weapon-sim';
import { AT, chunksWith } from './prop-scene';
import { round } from './round';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };
const WEST: InputState = { move: { x: -1, z: 0 }, aim: null, fire: false };

/** Open ground around AT, no director spawns; the survivor stands at AT. */
function openRun(): Run {
  const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
  run.player.x = run.player.prevX = AT.x;
  run.player.z = run.player.prevZ = AT.z;
  return run;
}

function stepFor(run: Run, seconds: number, input: InputState = IDLE): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

const ofType = <T extends RunEvent['type']>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);

describe('Runner (X4)', () => {
  it('has little health and damage, and is scaled by the curve in both but not in speed', () => {
    expect(RUNNER.hp).toBeLessThan(WALKER.hp);
    expect(RUNNER.damage).toBeLessThan(WALKER.damage);
    expect(RUNNER.windup).toBeLessThan(WALKER.windup);
    expect(RUNNER.cooldown).toBeLessThan(WALKER.cooldown);
    const run = openRun();
    run.time = 9 * 60;
    const r = run.spawnEnemy('runner', AT.x + 30, AT.z);
    expect(r.maxHp).toBeCloseTo(RUNNER.hp * DIFFICULTY[9]!.hpMul, 9);
    expect(r.damage).toBeCloseTo(RUNNER.damage * DIFFICULTY[9]!.damageMul, 9);
    expect(r.speed).toBeGreaterThanOrEqual(RUNNER.speed * (1 - RUNNER.speedJitter) - 1e-9);
    expect(r.speed).toBeLessThanOrEqual(RUNNER.speed * (1 + RUNNER.speedJitter) + 1e-9);
  });

  it('catches the survivor running away at the top move speed, and strikes', () => {
    const run = openRun();
    for (let lv = 0; lv < 10; lv++) run.applyUpgrade({ kind: 'upgrade', id: 'move', from: lv, to: lv + 1 });
    expect(run.player.stats.moveSpeed).toBeCloseTo(7.5, 9);
    run.spawnEnemy('runner', AT.x + 8, AT.z);
    const events = stepFor(run, 12, WEST);
    expect(ofType(events, 'runnerPounce').length).toBeGreaterThan(0);
    expect(ofType(events, 'playerHurt').length).toBeGreaterThan(0);
  });

  it('springs fast: its blow lands 0.16 s after it starts, then again soon after', () => {
    const run = openRun();
    run.spawnEnemy('runner', AT.x + 0.9, AT.z);
    const first = stepFor(run, 0.1);
    expect(ofType(first, 'runnerPounce')).toHaveLength(1);
    expect(run.player.hp).toBe(PLAYER.maxHp);
    stepFor(run, 0.1);
    expect(run.player.hp).toBe(PLAYER.maxHp - RUNNER.damage);
    // Cooldown 0.5 s: a second blow inside a second.
    stepFor(run, 0.9);
    expect(run.player.hp).toBe(PLAYER.maxHp - 2 * RUNNER.damage);
  });

  it('leaves 2 XP when shot dead', () => {
    expect(XP_VALUE.runner).toBe(2);
  });
});

describe('Tank (X5)', () => {
  it('is the slowest zombie, slowest to strike, with health and damage growing with the curve (Y5), its speed fixed', () => {
    for (const k of ['walker', 'spitter', 'runner', 'exploder', 'boss'] as EnemyKind[]) {
      const run = openRun();
      const e = run.spawnEnemy(k, AT.x + 30, AT.z);
      expect(TANK.speed, k).toBeLessThan(e.speed);
    }
    expect(TANK.cooldown).toBeGreaterThan(Math.max(WALKER.cooldown, RUNNER.cooldown));
    expect(TANK.scalesWithTime).toBe(true);
    expect(TANK.speedScales).toBe(false);
    const run = openRun();
    run.time = 9 * 60;
    const t = run.spawnEnemy('tank', AT.x + 30, AT.z);
    expect(t.maxHp).toBeCloseTo(TANK.hp * DIFFICULTY[9]!.hpMul, 9);
    expect(t.damage).toBeCloseTo(TANK.damage * DIFFICULTY[9]!.damageMul, 9);
    expect(t.speed).toBe(TANK.speed);
  });

  it('comes at 5:00 about as strong as before it grew, and at 10:00 is still weaker than the Giant (Y5)', () => {
    const at = (min: number) => {
      const run = openRun();
      run.time = min * 60;
      return run.spawnEnemy('tank', AT.x + 30, AT.z);
    };
    // Before Y5 every Tank had 900 health and 24 damage.
    expect(at(5).maxHp).toBeCloseTo(980, 6);
    expect(at(5).damage).toBeCloseTo(16.8, 6);
    expect(at(10).maxHp).toBeCloseTo(1900, 6);
    expect(at(10).damage).toBeCloseTo(25.8, 6);
    // Eren: "10. dakikadaki gelen boss'tan daha güçlü olmayacak şekilde". The curve stops at 10:00.
    for (let s = 0; s <= 15 * 60; s += 15) {
      const t = at(s / 60);
      expect(t.maxHp, `${s}s`).toBeLessThan(BOSS.hp);
      expect(t.damage, `${s}s`).toBeLessThan(BOSS.damage);
    }
  });

  it('stops a round with piercing left', () => {
    const run = openRun();
    const [a, tank, b] = (['walker', 'tank', 'walker'] as const).map((k, i) => run.spawnEnemy(k, AT.x + 2 + i * 2, AT.z));
    run.enemies.forEach((e, i) => run.hash.insert(i, e.x, e.z));
    run.bullets.push(round({ x: AT.x, z: AT.z, prevX: AT.x, prevZ: AT.z, dirX: 1, dirZ: 0, traveled: 0, damage: 5, speed: RIFLE.bulletSpeed, range: RIFLE.range, alive: true, pierce: 5, hits: [], knockback: 0.25, critChance: 0 }));
    for (let i = 0; i < 60 && run.bullets.length > 0; i++) updateBullets(run, DT);
    expect(a!.maxHp - a!.hp).toBeGreaterThan(0);
    expect(tank!.maxHp - tank!.hp).toBeGreaterThan(0);
    expect(b!.maxHp - b!.hp).toBe(0);
  });

  it('is not pushed by rounds, and pushes the survivor rather than being pushed', () => {
    const run = openRun();
    const t = run.spawnEnemy('tank', AT.x + 0.5, AT.z);
    run.damageEnemy(t, 1, 1, 0);
    expect(t.knockX).toBe(0);
    run.step(DT, IDLE);
    expect(t.x).toBeCloseTo(AT.x + 0.5, 6);
    expect(run.player.x).toBeLessThan(AT.x);
  });

  it('raises its fists with the landing point fixed in front of it, and the slam goes on when the survivor steps aside', () => {
    const run = openRun();
    const t = run.spawnEnemy('tank', AT.x + 2.2, AT.z);
    const start = stepFor(run, DT);
    const windup = ofType(start, 'tankWindup');
    expect(windup).toHaveLength(1);
    expect(windup[0]!.x).toBeCloseTo(t.x - TANK_SLAM.forward, 6);
    expect(windup[0]!.z).toBeCloseTo(t.z, 6);
    // The survivor walks north, out of the Tank's line but not out of the blast: it does not turn after them.
    const facing = t.facing;
    const mid = stepFor(run, 0.5, { move: { x: 0, z: 1 }, aim: null, fire: false });
    expect(t.facing).toBe(facing);
    expect(ofType(mid, 'tankSlam')).toHaveLength(0);
    const end = stepFor(run, 0.6, IDLE);
    const slam = ofType(end, 'tankSlam');
    expect(slam).toHaveLength(1);
    expect(slam[0]!.x).toBeCloseTo(windup[0]!.x, 6);
    // 2.5 m north of a point 1.1 m in front: inside the 3.2 m blast.
    expect(slam[0]!.hit).toBe(true);
    expect(run.player.hp).toBeCloseTo(PLAYER.maxHp - t.damage, 9);
    expect(ofType(end, 'playerHurt')[0]!.source).toBe('slam');
  });

  it('misses a survivor who gets out of the blast in time', () => {
    const run = openRun();
    run.spawnEnemy('tank', AT.x + 2.2, AT.z);
    const events = stepFor(run, 1.2, WEST);
    const slam = ofType(events, 'tankSlam');
    expect(slam).toHaveLength(1);
    expect(slam[0]!.hit).toBe(false);
    expect(run.player.hp).toBe(PLAYER.maxHp);
  });

  it('never more than two at once', async () => {
    const { SpawnDirector } = await import('../../src/sim/spawner');
    const { Rng } = await import('../../src/core/rng');
    const run = openRun();
    run.spawnEnemy('tank', AT.x + 30, AT.z);
    run.spawnEnemy('tank', AT.x - 30, AT.z);
    const director = new SpawnDirector(new Rng(3));
    const allTanks = { targetAlive: 10, perSec: 1, spitterShare: 0, runnerShare: 0, exploderShare: 0, tankShare: 1 };
    for (let i = 0; i < 50; i++) expect(director.pickKind(run, allTanks)).toBe('walker');
    run.killEnemy(run.enemies[0]!, 1, 0);
    expect(director.pickKind(run, allTanks)).toBe('tank');
    expect(TANK_SLAM.maxAlive).toBe(2);
  });

  it('takes heavy steps the camera feels', () => {
    const run = openRun();
    run.spawnEnemy('tank', AT.x + 12, AT.z);
    const events = stepFor(run, 3);
    expect(ofType(events, 'tankStep').length).toBeGreaterThanOrEqual(Math.floor((3 * TANK.speed) / (SIM.tankStride / 2)) - 1);
  });
});

describe('Exploder (X6)', () => {
  it('is a little slower than a walker and has a little more health', () => {
    expect(EXPLODER.speed).toBeLessThan(WALKER.speed);
    expect(EXPLODER.speed).toBeGreaterThan(WALKER.speed * 0.85);
    expect(EXPLODER.hp).toBeGreaterThan(WALKER.hp);
    expect(EXPLODER.hp).toBeLessThan(WALKER.hp * 1.3);
  });

  it('bursts the moment the survivor comes within reach: blast damage, no body, no kill, no XP', () => {
    const run = openRun();
    const e = run.spawnEnemy('exploder', AT.x + 3, AT.z);
    const events = stepFor(run, 1.5);
    const boom = ofType(events, 'explosion');
    expect(boom).toHaveLength(1);
    expect(boom[0]).toMatchObject({ id: e.id, shot: false, hitPlayer: true });
    expect(run.player.hp).toBe(PLAYER.maxHp - EXPLODER.damage);
    expect(ofType(events, 'playerHurt')[0]!.source).toBe('blast');
    expect(run.kills).toBe(0);
    expect(run.orbs).toHaveLength(0);
    expect(ofType(events, 'enemyDied')).toHaveLength(0);
    expect(run.enemies).toHaveLength(0);
  });

  it('bursts when shot dead too: it counts as a kill and leaves its XP, and the blast reaches the survivor nearby', () => {
    const run = openRun();
    const e = run.spawnEnemy('exploder', AT.x + 2, AT.z);
    const killed = run.damageEnemy(e, 1000, 1, 0);
    expect(killed).toBe(true);
    const events = run.drainEvents();
    expect(ofType(events, 'explosion')[0]).toMatchObject({ shot: true, hitPlayer: true });
    expect(run.kills).toBe(1);
    expect(run.orbs.reduce((n, o) => n + o.value, 0)).toBe(XP_VALUE.exploder);
    expect(e.burst).toBe(true);
  });

  it('shot dead far away, its blast does not reach the survivor', () => {
    const run = openRun();
    const e = run.spawnEnemy('exploder', AT.x + EXPLODER_BLAST.radius + 1, AT.z);
    run.damageEnemy(e, 1000, 1, 0);
    expect(ofType(run.drainEvents(), 'explosion')[0]!.hitPlayer).toBe(false);
    expect(run.player.hp).toBe(PLAYER.maxHp);
  });

  it('never hurts other zombies', () => {
    const run = openRun();
    const e = run.spawnEnemy('exploder', AT.x + 10, AT.z);
    const w = run.spawnEnemy('walker', AT.x + 10.5, AT.z);
    run.damageEnemy(e, 1000, 1, 0);
    expect(w.hp).toBe(w.maxHp);
    expect(w.alive).toBe(true);
  });

  it('hits harder than the Tank, all run long, but never kills from full health in one blast', () => {
    expect(EXPLODER.damage).toBeGreaterThan(TANK.damage);
    const run = openRun();
    run.time = 10 * 60;
    // Both grow with the curve, so at the same moment the blast is still the bigger hit.
    const tank = run.spawnEnemy('tank', AT.x - 30, AT.z);
    const e = run.spawnEnemy('exploder', AT.x + 2, AT.z);
    expect(e.damage).toBeGreaterThan(tank.damage);
    run.damageEnemy(e, 1000, 1, 0);
    expect(run.player.hp).toBeGreaterThan(0);
    expect(PLAYER.maxHp - run.player.hp).toBeLessThanOrEqual(PLAYER.maxHp * EXPLODER_BLAST.maxShareOfMaxHp);
  });

  it('still never kills from full health when the max health is cut low', () => {
    const run = openRun();
    run.time = 10 * 60;
    run.cheatStep('maxHp', -1);
    run.cheatStep('maxHp', -1);
    run.player.hp = run.player.maxHp;
    const e = run.spawnEnemy('exploder', AT.x + 2, AT.z);
    run.damageEnemy(e, 1000, 1, 0);
    expect(run.player.hp).toBeGreaterThan(0);
  });
});
