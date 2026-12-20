/**
 * Supply crates (U2): a military crate drops at a random time somewhere near
 * the survivor, one at a time. Rounds break it; only then is its loot rolled
 * (heal, a level's worth of XP, or a short damage or fire rate boost), and the
 * survivor walks over the loot to take it. Bodies, spit and XP orbs do not go
 * through the crate.
 */
import { describe, expect, it } from 'vitest';
import { CRATE, LOOT_KINDS, PISTOL, RUN, type LootKind } from '../../src/config/balance';
import { distanceTo } from '../../src/sim/colliders';
import { Spit, type Orb } from '../../src/sim/entities';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { xpToNext } from '../../src/sim/leveling';
import { Run } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { damageAt } from '../../src/sim/weapon-sim';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

function openRun(seed = 1, aimMode: 'manual' | 'auto' = 'manual'): Run {
  return new Run({ seed, aimMode, spawning: false, crates: true, chunks: chunksWith([]) });
}

function play(run: Run, seconds: number, input: InputState = IDLE): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

const of = <T extends RunEvent['type']>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);

/** Radius of the circle around the crate's box. */
const CRATE_R = Math.hypot(CRATE.halfLength, CRATE.halfWidth);

describe('when crates drop', () => {
  it('the first one drops between firstMinSec and firstMaxSec, alone', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = openRun(seed);
      const early = play(run, CRATE.firstMinSec - 0.5);
      expect(run.crate, `seed ${seed}`).toBeNull();
      expect(of(early, 'crateDropped')).toHaveLength(0);
      const later = play(run, CRATE.firstMaxSec - CRATE.firstMinSec + 1);
      expect(run.crate, `seed ${seed}`).not.toBeNull();
      expect(of(later, 'crateDropped')).toHaveLength(1);
    }
  });

  it('no second crate drops while one is still standing', () => {
    const run = openRun();
    play(run, CRATE.firstMaxSec + 1);
    const first = run.crate;
    const events = play(run, 200);
    expect(run.crate).toBe(first);
    expect(of(events, 'crateDropped')).toHaveLength(0);
  });

  it('the next one drops nextMinSec..nextMaxSec after the last one broke', () => {
    const run = openRun();
    play(run, CRATE.firstMaxSec + 1);
    const crate = run.crate;
    expect(crate).not.toBeNull();
    if (!crate) return;
    run.damageCrate(crate, crate.hp, 0, 1);
    expect(run.crate).toBeNull();
    play(run, CRATE.nextMinSec - 0.5);
    expect(run.crate).toBeNull();
    const events = play(run, CRATE.nextMaxSec - CRATE.nextMinSec + 1);
    expect(run.crate).not.toBeNull();
    expect(of(events, 'crateDropped')).toHaveLength(1);
  });

  it('do not drop when the run is made without them', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
    play(run, CRATE.firstMaxSec + 5);
    expect(run.crate).toBeNull();
  });
});

describe('where crates drop', () => {
  it('minDist..maxDist from the survivor, on open, reachable ground of the real city', () => {
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const run = new Run({ seed, aimMode: 'manual', spawning: false, crates: true });
      const events = play(run, CRATE.firstMaxSec + 1);
      const c = run.crate;
      expect(c, `seed ${seed}`).not.toBeNull();
      if (!c) continue;
      const spawned = of(events, 'crateDropped')[0];
      expect(spawned?.x).toBe(c.x);
      const d = Math.hypot(c.x - run.player.x, c.z - run.player.z);
      expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(CRATE.minDist);
      expect(d, `seed ${seed}`).toBeLessThanOrEqual(CRATE.maxDist);
      expect(run.map.isWalkable(c.x, c.z), `seed ${seed}`).toBe(true);
      expect(run.map.blockedAt(c.x, c.z, CRATE_R), `seed ${seed}`).toBe(false);
      expect(run.flow.reachable(c.x, c.z), `seed ${seed}`).toBe(true);
    }
  });

  it('a crate holds no loot: what it gives is rolled when it breaks', () => {
    const run = openRun();
    const crate = run.placeCrate(run.player.x, run.player.z + 3);
    const keys = Object.keys(crate).map((k) => k.toLowerCase());
    for (const k of keys) {
      expect(k).not.toContain('loot');
      expect(k).not.toContain('kind');
    }
  });
});

describe('breaking a crate', () => {
  /** Survivor at the start, crate `dist` m ahead (+Z). */
  function facingCrate(dist: number): Run {
    const run = openRun();
    run.placeCrate(run.player.x, run.player.z + dist);
    run.drainEvents();
    return run;
  }
  const FIRE_NORTH: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: true };

  it('rounds strike it, take its health and stop there', () => {
    const run = facingCrate(4);
    const crate = run.crate;
    if (!crate) throw new Error('no crate');
    const behind = run.spawnEnemy('walker', run.player.x, run.player.z + 6);
    behind.speed = 0;
    const events = play(run, 0.4, FIRE_NORTH);
    const hits = of(events, 'crateHit');
    expect(hits.length).toBeGreaterThan(0);
    // Each round's damage where it struck: a little less than at the muzzle (Z7).
    const dealt = hits.reduce((sum, h) => sum + h.damage, 0);
    expect(crate.hp).toBeCloseTo(CRATE.hp - dealt, 6);
    expect(hits[0]!.damage).toBeCloseTo(
      damageAt({ damage: PISTOL.damage, traveled: hits[0]!.z - run.player.z, range: PISTOL.range }),
      1,
    );
    expect(hits[0]!.damage).toBeLessThan(PISTOL.damage);
    // The first hit is on the crate's near face, not at its centre.
    expect(hits[0]?.z).toBeCloseTo(crate.z - CRATE.halfWidth, 1);
    expect(behind.hp).toBe(behind.maxHp);
    expect(of(events, 'bulletHit')).toHaveLength(0);
  });

  it('at zero health it breaks into one loot of a rolled kind, where it stood', () => {
    const run = facingCrate(4);
    const crate = run.crate;
    if (!crate) throw new Error('no crate');
    const events = play(run, 4, FIRE_NORTH);
    expect(run.crate).toBeNull();
    expect(crate.alive).toBe(false);
    const broken = of(events, 'crateBroken');
    expect(broken).toHaveLength(1);
    expect(LOOT_KINDS).toContain(broken[0]?.kind);
    expect(run.loot).toHaveLength(1);
    expect(run.loot[0]?.kind).toBe(broken[0]?.kind);
    expect(run.loot[0]?.x).toBeCloseTo(crate.x, 6);
    expect(run.loot[0]?.z).toBeCloseTo(crate.z, 6);
    expect(of(events, 'crateHit').filter((h) => h.broken)).toHaveLength(1);
    expect(run.tally.cratesOpened).toBe(1);
    // A crate is not a zombie: no kill, no zombie hit.
    expect(run.kills).toBe(0);
    expect(run.tally.hits).toBe(0);
    expect(run.tally.damageDealt).toBe(0);
  });

  it('every kind of loot comes up, about equally often', () => {
    const run = openRun(7);
    const counts: Record<LootKind, number> = { heal: 0, xp: 0, damage: 0, attackSpeed: 0 };
    const n = 800;
    for (let i = 0; i < n; i++) {
      const c = run.placeCrate(run.player.x + 5, run.player.z);
      run.damageCrate(c, c.hp, 1, 0);
    }
    for (const l of run.loot) counts[l.kind]++;
    for (const k of LOOT_KINDS) {
      expect(counts[k], k).toBeGreaterThan(n / 4 - 60);
      expect(counts[k], k).toBeLessThan(n / 4 + 60);
    }
  });
});

describe('taking the loot', () => {
  /** Drops loot of `kind` on the survivor and steps once. */
  function take(run: Run, kind: LootKind): RunEvent[] {
    run.dropLoot(kind, run.player.x + 0.3, run.player.z);
    return play(run, DT);
  }

  it('the survivor takes loot by walking over it, and only then', () => {
    const run = openRun();
    const loot = run.dropLoot('damage', run.player.x + CRATE.pickupRadius + 1, run.player.z);
    play(run, 0.5);
    expect(loot.alive).toBe(true);
    const events = play(run, 0.6, { move: { x: 1, z: 0 }, aim: null, fire: false });
    expect(loot.alive).toBe(false);
    expect(run.loot).toHaveLength(0);
    expect(of(events, 'lootCollected')).toHaveLength(1);
  });

  it('heal restores healFraction of max health, never past the max', () => {
    const run = openRun();
    const p = run.player;
    p.hp = 30;
    const events = take(run, 'heal');
    expect(p.hp).toBeCloseTo(30 + p.maxHp * CRATE.healFraction, 6);
    expect(of(events, 'lootCollected')[0]?.amount).toBeCloseTo(p.maxHp * CRATE.healFraction, 6);
    p.hp = p.maxHp - 5;
    const capped = take(run, 'heal');
    expect(p.hp).toBe(p.maxHp);
    expect(of(capped, 'lootCollected')[0]?.amount).toBeCloseTo(5, 6);
  });

  it('a medkit stays on the ground while health is full, and is taken once hurt', () => {
    const run = openRun();
    const p = run.player;
    p.hp = p.maxHp;
    const kit = run.dropLoot('heal', p.x + 0.3, p.z);
    const idle = play(run, 0.5);
    expect(kit.alive).toBe(true);
    expect(of(idle, 'lootCollected')).toHaveLength(0);
    p.hp = p.maxHp - 10;
    const hurt = play(run, DT);
    expect(kit.alive).toBe(false);
    expect(of(hurt, 'lootCollected')[0]?.amount).toBeCloseTo(10, 6);
  });

  it('XP gives exactly one level worth, and the level-up cards follow', () => {
    const run = openRun();
    const p = run.player;
    p.xp.xp = 3;
    const need = xpToNext(p.xp.level);
    const events = take(run, 'xp');
    expect(p.xp.level).toBe(2);
    expect(p.xp.xp).toBe(3);
    expect(of(events, 'levelUp')).toHaveLength(1);
    expect(of(events, 'lootCollected')[0]?.amount).toBe(need);
    expect(run.tally.xpCollected).toBe(need);
    expect(run.state).toBe('levelup');
  });

  it('damage: +boostPct for boostSec, then back to normal', () => {
    const run = openRun();
    const base = run.player.stats.damage;
    take(run, 'damage');
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + CRATE.boostPct), 6);
    expect(run.boosts.damage).toBeGreaterThan(CRATE.boostSec - 0.1);
    play(run, CRATE.boostSec - 0.2);
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + CRATE.boostPct), 6);
    const events = play(run, 0.4);
    expect(run.player.stats.damage).toBeCloseTo(base, 6);
    expect(run.boosts.damage).toBe(0);
    expect(of(events, 'boostEnded')).toEqual([{ type: 'boostEnded', kind: 'damage' }]);
  });

  it('fire rate: +boostPct for boostSec', () => {
    const run = openRun();
    const base = run.player.stats.fireRate;
    take(run, 'attackSpeed');
    expect(run.player.stats.fireRate).toBeCloseTo(base * (1 + CRATE.boostPct), 6);
    expect(run.player.stats.fireInterval).toBeCloseTo(1 / (base * (1 + CRATE.boostPct)), 6);
    play(run, CRATE.boostSec + 0.2);
    expect(run.player.stats.fireRate).toBeCloseTo(base, 6);
  });

  it('the same boost again restarts its clock and does not stack', () => {
    const run = openRun();
    const base = run.player.stats.damage;
    take(run, 'damage');
    play(run, 10);
    take(run, 'damage');
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + CRATE.boostPct), 6);
    expect(run.boosts.damage).toBeGreaterThan(CRATE.boostSec - 0.1);
  });

  it('a boost adds to the upgrade percentages (summed first) and outlives a card pick', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'upgrade', id: 'damage', from: 0, to: 1 });
    take(run, 'damage');
    const expected = computeStats(run.player.levels, { damagePct: CRATE.boostPct, attackSpeedPct: 0 });
    expect(run.player.stats.damage).toBeCloseTo(expected.damage, 6);
    expect(expected.damageBonus).toBeCloseTo(computeStats(run.player.levels).damageBonus + CRATE.boostPct, 9);
    run.applyUpgrade({ kind: 'upgrade', id: 'move', from: 0, to: 1 });
    expect(run.player.stats.damage).toBeCloseTo(expected.damage, 6);
  });
});

describe('nothing goes through a crate', () => {
  it('the survivor walks into it and stops at its side', () => {
    const run = openRun();
    const crate = run.placeCrate(run.player.x, run.player.z + 3);
    let deepest = 0;
    for (let i = 0; i < 120; i++) {
      run.step(DT, { move: { x: 0, z: 1 }, aim: null, fire: false });
      deepest = Math.max(deepest, -distanceTo(crate.collider, run.player.x, run.player.z) + 0.4);
    }
    expect(run.player.z).toBeLessThan(crate.z);
    expect(deepest).toBeLessThan(0.02);
  });

  it('a zombie walks around it, never through it', () => {
    const run = openRun();
    const p = run.player;
    const crate = run.placeCrate(p.x, p.z + 4);
    const e = run.spawnEnemy('walker', p.x, p.z + 8);
    run.invulnerable = true;
    let deepest = 0;
    for (let i = 0; i < 300; i++) {
      run.step(DT, IDLE);
      deepest = Math.max(deepest, e.radius - distanceTo(crate.collider, e.x, e.z));
    }
    expect(deepest).toBeLessThan(0.02);
  });

  it('spit coming down onto the crate splashes on it', () => {
    /** Where spit fired from 7 m out, landing 1 m short of the survivor, splashes. */
    function landing(withCrate: boolean): number | undefined {
      const run = openRun();
      const p = run.player;
      run.invulnerable = true;
      if (withCrate) run.placeCrate(p.x, p.z + 1.6);
      run.spits.push(new Spit(p.x, p.z + 7, 0, -1, 6, 9, 5, 0.15));
      const landed = of(play(run, 1.2), 'spitLanded');
      expect(landed).toHaveLength(1);
      expect(landed[0]?.hitPlayer).toBe(false);
      return landed[0] && landed[0].z - p.z;
    }
    expect(landing(false)).toBeCloseTo(1, 3);
    // Low over the crate near the end of its arc: it comes down on the lid.
    const onCrate = landing(true) ?? 0;
    expect(onCrate).toBeGreaterThan(1.6 - CRATE.halfWidth);
    expect(onCrate).toBeLessThan(1.6 + CRATE.halfWidth);
  });

  it('an XP orb bounces off it', () => {
    const run = openRun();
    const p = run.player;
    run.player.x = p.x - 20;
    const crate = run.placeCrate(p.x + 20, p.z + 3);
    const orb: Orb = {
      id: run.nextOrbId++,
      x: crate.x,
      z: crate.z - 1.5,
      prevX: crate.x,
      prevZ: crate.z - 1.5,
      value: 1,
      vx: 0,
      vz: 12,
      magnet: false,
      alive: true,
      age: 0,
    };
    run.orbs.push(orb);
    let deepest = -Infinity;
    for (let i = 0; i < 60; i++) {
      run.step(DT, IDLE);
      deepest = Math.max(deepest, 0.12 - distanceTo(crate.collider, orb.x, orb.z));
    }
    expect(deepest).toBeLessThan(0.02);
    expect(orb.z).toBeLessThan(crate.z);
  });
});

describe('auto aim and crates', () => {
  /** First shot direction of a run in auto aim. */
  function firstShot(run: Run): { dirX: number; dirZ: number } | undefined {
    const events = play(run, 0.3);
    return of(events, 'shot')[0];
  }

  it('shoots a crate in range that is nearer than every zombie', () => {
    const run = openRun(1, 'auto');
    const p = run.player;
    run.placeCrate(p.x + 4, p.z);
    run.spawnEnemy('walker', p.x, p.z + 7).speed = 0;
    const shot = firstShot(run);
    expect(shot?.dirX).toBeCloseTo(1, 1);
  });

  it('a nearer zombie comes first', () => {
    const run = openRun(1, 'auto');
    const p = run.player;
    run.placeCrate(p.x + 5, p.z);
    run.spawnEnemy('walker', p.x, p.z + 3).speed = 0;
    const shot = firstShot(run);
    expect(shot?.dirZ).toBeCloseTo(1, 1);
  });

  it('a crate out of range is left alone', () => {
    const run = openRun(1, 'auto');
    const p = run.player;
    run.placeCrate(p.x + PISTOL.range + 2, p.z);
    expect(firstShot(run)).toBeUndefined();
  });
});
