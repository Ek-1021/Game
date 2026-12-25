import { describe, expect, it } from 'vitest';
import { AIM_TURN, BOSS, DAMAGE_FALLOFF, DIFFICULTY, RUN, SPITTER, WALKER } from '../../src/config/balance';
import type { AimMode, InputState } from '../../src/sim/input';
import type { RunEvent } from '../../src/sim/events';
import { PLAYER_START } from '../../src/sim/city-layout';
import { Run } from '../../src/sim/run';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

/** A run on seed 1 with no director spawns, so each test places its own zombies. */
function quietRun(aimMode: AimMode = 'manual'): Run {
  return new Run({ seed: 1, aimMode, spawning: false, start: PLAYER_START });
}

function stepFor(run: Run, seconds: number, input: InputState = IDLE): RunEvent[] {
  const events: RunEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

function count(events: RunEvent[], type: RunEvent['type']): number {
  return events.filter((e) => e.type === type).length;
}

describe('Run: player', () => {
  it('starts where it is told and walks at base speed', () => {
    const run = quietRun();
    expect(run.player.x).toBe(20);
    expect(run.player.z).toBe(20);
    stepFor(run, 1, { move: { x: 1, z: 0 }, aim: null, fire: false });
    expect(Math.abs(run.player.x - 25)).toBeLessThan(0.05);
    expect(Math.abs(run.player.z - 20)).toBeLessThan(0.05);
  });
});

describe('Run: pistol', () => {
  it('auto aim hits the nearest zombie for 10 damage', () => {
    const run = quietRun('auto');
    const w = run.spawnEnemy('walker', 25, 20);
    let hit = false;
    for (let i = 0; i < Math.round(2 / DT) && !hit; i++) {
      run.step(DT, IDLE);
      hit = run.drainEvents().some((e) => e.type === 'bulletHit' && e.enemyId === w.id);
    }
    expect(hit).toBe(true);
    // 10 less the little the round lost flying the 5 m (Z7).
    const dealt = WALKER.hp - w.hp;
    expect(dealt).toBeLessThan(10);
    expect(dealt).toBeGreaterThan(10 * (1 - DAMAGE_FALLOFF.atMaxRange));
  });

  it('manual aim does not fire while the trigger is up', () => {
    const run = quietRun('manual');
    run.spawnEnemy('walker', 25, 20);
    const events = stepFor(run, 2);
    expect(count(events, 'shot')).toBe(0);
  });

  it('manual aim fires along the aim direction, once the gun has turned to it (Z2)', () => {
    const run = quietRun('manual');
    // The survivor starts facing -z: the pistol turns half a circle first.
    const aim = { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: true };
    let shot: RunEvent | undefined;
    let steps = 0;
    for (; steps < 60 && !shot; steps++) {
      run.step(DT, aim);
      shot = run.drainEvents().find((e) => e.type === 'shot');
    }
    expect(shot).toBeDefined();
    if (shot?.type !== 'shot') return;
    expect(Math.acos(Math.min(1, shot.dirZ))).toBeLessThanOrEqual(AIM_TURN.manualTolerance + 1e-9);
    // Half a circle at the pistol's rate takes about π / 12 s.
    expect(steps * DT).toBeGreaterThan((Math.PI - AIM_TURN.manualTolerance) / (AIM_TURN.baseRate * 1.0) - DT);
  });

  it('fires 1.6 shots per second at level 1', () => {
    const run = quietRun('auto');
    run.invulnerable = true;
    run.spawnEnemy('boss', 14, 26);
    const events = stepFor(run, 10);
    const shots = count(events, 'shot');
    expect(shots).toBeGreaterThanOrEqual(15);
    expect(shots).toBeLessThanOrEqual(17);
  });
});

describe('Run: walker', () => {
  it('winds up for 0.45 s, then hits for 10', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21, 20);
    const early = stepFor(run, 0.4);
    expect(count(early, 'walkerWindup')).toBe(1);
    expect(run.player.hp).toBe(100);
    const late = stepFor(run, 0.15);
    expect(count(late, 'playerHurt')).toBe(1);
    expect(run.player.hp).toBe(90);
  });

  it('misses if the player steps away during the windup', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21, 20);
    stepFor(run, 0.6, { move: { x: -1, z: 0 }, aim: null, fire: false });
    expect(run.player.hp).toBe(100);
  });

  it('two hits inside the 0.4 s invulnerability window deal damage once', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21, 20);
    run.spawnEnemy('walker', 19, 20);
    const events = stepFor(run, 0.6);
    expect(count(events, 'playerHurt')).toBe(1);
    expect(run.player.hp).toBe(90);
  });

  it('kills the player and ends the run in defeat', () => {
    const run = quietRun();
    run.player.hp = 5;
    run.spawnEnemy('walker', 21, 20);
    const events = stepFor(run, 0.6);
    expect(run.state).toBe('defeat');
    expect(count(events, 'defeat')).toBe(1);
  });
  it('the hit flash of a killed zombie fades like a living one', () => {
    const run = quietRun();
    const w = run.spawnEnemy('walker', 6, 0);
    run.damageEnemy(w, 1000, 1, 0);
    expect(w.alive).toBe(false);
    expect(w.flash).toBe(1);
    stepFor(run, 0.3);
    expect(w.flash).toBeLessThan(0.1);
  });
});

describe('Run: spitter', () => {
  it('holds its range and spits acid for 12', () => {
    const run = quietRun();
    // Inside the band it likes to stand in, so it stays put.
    const z = run.player.z + (SPITTER.preferredMin + SPITTER.preferredMax) / 2;
    expect(run.map.isWalkable(run.player.x, z)).toBe(true);
    const s = run.spawnEnemy('spitter', run.player.x, z);
    const events = stepFor(run, 3);
    expect(count(events, 'spitCharge')).toBeGreaterThanOrEqual(1);
    expect(count(events, 'spitFired')).toBeGreaterThanOrEqual(1);
    expect(run.player.hp).toBe(88);
    expect(Math.hypot(s.x - run.player.x, s.z - z)).toBeLessThan(0.2);
  });

  it('walks in from beyond its reach before it spits', () => {
    const run = quietRun();
    const z = run.player.z + SPITTER.fireRange + 1.5;
    expect(run.map.isWalkable(run.player.x, z)).toBe(true);
    const s = run.spawnEnemy('spitter', run.player.x, z);
    const events: RunEvent[] = [];
    let distAtCharge = Infinity;
    for (let i = 0; i < 4 * 60 && distAtCharge === Infinity; i++) {
      const evs = stepFor(run, DT);
      events.push(...evs);
      if (evs.some((e) => e.type === 'spitCharge')) distAtCharge = Math.hypot(s.x - run.player.x, s.z - run.player.z);
    }
    expect(distAtCharge).toBeLessThanOrEqual(SPITTER.fireRange);
  });
});

describe('Run: XP and level-ups', () => {
  it('a dead walker drops 1 XP and a dead spitter 3; orbs in range are collected', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21.5, 20);
    run.debugKillAll();
    expect(run.orbs.map((o) => o.value)).toEqual([1]);
    const first = stepFor(run, 1);
    expect(count(first, 'xpCollected')).toBe(1);
    expect(run.player.xp.xp).toBe(1);
    run.spawnEnemy('spitter', 21.5, 20);
    run.debugKillAll();
    expect(run.orbs.map((o) => o.value)).toEqual([3]);
    stepFor(run, 1);
    expect(run.player.xp.xp).toBe(4);
    expect(run.kills).toBe(2);
  });

  it('a double level-up shows two card rounds in a row', () => {
    const run = quietRun();
    run.debugGrantXp(13);
    expect(run.state).toBe('levelup');
    expect(run.choices).toHaveLength(3);
    run.choose(0);
    expect(run.state).toBe('levelup');
    expect(run.choices).toHaveLength(3);
    run.choose(0);
    expect(run.state).toBe('playing');
    expect(run.player.xp.level).toBe(3);
  });

  it('the hp card raises max HP and heals by the same amount', () => {
    const run = quietRun();
    run.player.hp = 50;
    run.debugGrantXp(5);
    run.applyUpgrade({ kind: 'upgrade', id: 'hp', from: 0, to: 1 });
    expect(run.player.maxHp).toBe(120);
    expect(run.player.hp).toBe(70);
  });

  it('the first-aid card heals 30% of max HP without overflowing', () => {
    const run = quietRun();
    run.player.hp = 90;
    run.applyUpgrade({ kind: 'heal' });
    expect(run.player.hp).toBe(100);
    run.player.hp = 40;
    run.applyUpgrade({ kind: 'heal' });
    expect(run.player.hp).toBe(70);
  });
});

describe('Run: boss and time', () => {
  it('the boss arrives at 10:00 with 2600 HP at 2.6x scale', () => {
    const run = new Run({ seed: 1, aimMode: 'auto' });
    run.debugSkipTo(RUN.bossTimeSec);
    run.step(DT, IDLE);
    const events = run.drainEvents();
    expect(run.boss).not.toBeNull();
    expect(run.boss?.hp).toBe(2600);
    expect(run.boss?.maxHp).toBe(2600);
    expect(run.boss?.scale).toBe(2.6);
    expect(count(events, 'bossSpawned')).toBe(1);
  });

  it('victory wins over a level-up in the same step', () => {
    const run = new Run({ seed: 1, aimMode: 'auto' });
    run.debugSkipTo(RUN.bossTimeSec);
    run.step(DT, IDLE);
    run.debugGrantXp(4);
    expect(run.state).toBe('playing');
    run.dropOrb(run.player.x, run.player.z, 1);
    run.debugKillAll();
    run.step(DT, IDLE);
    const events = run.drainEvents();
    expect(count(events, 'levelUp')).toBe(1);
    expect(run.state).toBe('victory');
    expect(count(events, 'victory')).toBe(1);
  });

  it('zombies spawned at minute 5 take the minute-5 health, damage and speed of the curve (W4)', () => {
    const run = quietRun();
    run.debugSkipTo(300);
    const w = run.spawnEnemy('walker', 25, 20);
    const d = DIFFICULTY[5]!;
    expect(w.maxHp).toBeCloseTo(WALKER.hp * d.hpMul, 9);
    expect(w.hp).toBe(w.maxHp);
    expect(w.damage).toBeCloseTo(WALKER.damage * d.damageMul, 9);
    expect(w.speed).toBeGreaterThanOrEqual(WALKER.speed * d.speedMul * (1 - WALKER.speedJitter) - 1e-9);
    expect(w.speed).toBeLessThanOrEqual(WALKER.speed * d.speedMul * (1 + WALKER.speedJitter) + 1e-9);
  });

  it('the boss is spawned as defined, whatever the time', () => {
    const run = quietRun();
    run.debugSkipTo(600);
    const b = run.spawnEnemy('boss', 25, 20);
    expect(b.maxHp).toBe(BOSS.hp);
    expect(b.damage).toBe(BOSS.damage);
  });
});

describe('Run: tally for the stats screen', () => {
  it('starts at zero', () => {
    expect(quietRun().tally).toEqual({ damageDealt: 0, damageTaken: 0, xpCollected: 0, shotsFired: 0, hits: 0, cratesOpened: 0, dodges: 0, crits: 0 });
  });

  it('counts shots, hits and the health a round really took', () => {
    const run = quietRun('auto');
    const w = run.spawnEnemy('walker', 25, 20);
    const events = stepFor(run, 2);
    expect(run.tally.shotsFired).toBe(count(events, 'shot'));
    expect(run.tally.hits).toBe(events.filter((e) => e.type === 'bulletHit' && e.enemyId !== null).length);
    expect(run.tally.hits).toBeGreaterThan(0);
    expect(run.tally.damageDealt).toBe(WALKER.hp - w.hp);
  });

  it('counts only the health left when a blow overkills', () => {
    const run = quietRun();
    const w = run.spawnEnemy('walker', 25, 20);
    w.hp = 4;
    run.damageEnemy(w, 10, 1, 0);
    expect(run.tally.damageDealt).toBe(4);
    run.damageEnemy(w, 10, 1, 0);
    expect(run.tally.damageDealt).toBe(4);
  });

  it('counts the health the player really lost, not blows the grace window stopped', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21, 20);
    run.spawnEnemy('walker', 19, 20);
    stepFor(run, 0.6);
    expect(run.tally.damageTaken).toBe(100 - run.player.hp);
    expect(run.tally.damageTaken).toBe(10);
  });

  it('counts only the health left on the final blow', () => {
    const run = quietRun();
    run.player.hp = 5;
    run.spawnEnemy('walker', 21, 20);
    stepFor(run, 0.6);
    expect(run.tally.damageTaken).toBe(5);
  });

  it('adds up the XP of every orb collected', () => {
    const run = quietRun();
    run.spawnEnemy('walker', 21.5, 20);
    run.spawnEnemy('spitter', 18.5, 20);
    run.debugKillAll();
    stepFor(run, 1);
    expect(run.tally.xpCollected).toBe(4);
  });
});
