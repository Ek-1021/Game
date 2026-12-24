/**
 * Supply crates (U2): a military crate drops at a random time somewhere near
 * the survivor, one at a time. Rounds break it; only then is its loot rolled,
 * each kind by its rarity (a heal, a boost, the magnet, a freeze, a level-up or
 * a gun), and the survivor walks over the loot to take it. Bodies, spit and XP orbs do not go
 * through the crate.
 */
import { describe, expect, it } from 'vitest';
import {
  CRATE,
  DEFAULT_CRATE_SETTINGS,
  LOOT_KINDS,
  LOOT_RARITY,
  MAGNET,
  NEW_GUN_LEVEL,
  NORMAL_RULES,
  PISTOL,
  RUN,
  SUPPLY_BOOST,
  type CrateSettings,
  type LootKind,
} from '../../src/config/balance';
import { distanceTo } from '../../src/sim/colliders';
import { lootChances } from '../../src/sim/crate-sim';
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

  /** Breaks `n` crates beside the survivor and counts what came out. */
  function breakMany(run: Run, n: number): Record<LootKind, number> {
    const counts = Object.fromEntries(LOOT_KINDS.map((k) => [k, 0])) as Record<LootKind, number>;
    for (let i = 0; i < n; i++) {
      const c = run.placeCrate(run.player.x + 5, run.player.z);
      run.damageCrate(c, c.hp, 1, 0);
    }
    for (const l of run.loot) counts[l.kind]++;
    return counts;
  }

  it('every kind of loot comes up, as often as its rarity says', () => {
    const n = 3000;
    const counts = breakMany(openRun(7), n);
    const chance = lootChances(LOOT_RARITY, NORMAL_RULES);
    expect(Object.values(chance).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (const k of LOOT_KINDS) {
      expect(chance[k], k).toBeGreaterThan(0);
      // Within four standard deviations of the expected count.
      expect(Math.abs(counts[k] - n * chance[k]), k).toBeLessThan(4 * Math.sqrt(n * chance[k] * (1 - chance[k])));
    }
    // Rarer is less often: the medkit most of all, a gun least of all.
    expect(chance.heal).toBeGreaterThan(chance.damage);
    expect(chance.damage).toBeGreaterThan(chance.freeze);
    expect(chance.freeze).toBeGreaterThan(chance.levelUp);
    expect(chance.levelUp).toBeGreaterThan(chance.gun);
  });

  it('never gives a loot set to never, nor one the rules leave out', () => {
    const rarity = { ...LOOT_RARITY, heal: 'never', gun: 'never' } as const;
    const run = new Run({ seed: 7, aimMode: 'manual', spawning: false, crates: true, chunks: chunksWith([]), crateSettings: { ...DEFAULT_CRATE_SETTINGS, rarity } });
    const counts = breakMany(run, 600);
    expect(counts.heal).toBe(0);
    expect(counts.gun).toBe(0);
    expect(lootChances(LOOT_RARITY, { noLoot: ['heal'] }).heal).toBe(0);
  });
});

describe('the player’s own crate settings', () => {
  const settings = (patch: Partial<CrateSettings>): CrateSettings => ({ ...DEFAULT_CRATE_SETTINGS, ...patch });
  const withSettings = (crateSettings: CrateSettings) =>
    new Run({ seed: 3, aimMode: 'manual', spawning: false, crates: true, chunks: chunksWith([]), crateSettings });

  it('the rate runs the wait faster', () => {
    const run = withSettings(settings({ rate: 3 }));
    expect(of(play(run, CRATE.firstMinSec / 3 - 0.5), 'crateDropped')).toHaveLength(0);
    expect(of(play(run, (CRATE.firstMaxSec - CRATE.firstMinSec) / 3 + 1.5), 'crateDropped')).toHaveLength(1);
  });

  it('no crate drops at rate 0, or with every loot set to never', () => {
    const never = Object.fromEntries(LOOT_KINDS.map((k) => [k, 'never'])) as CrateSettings['rarity'];
    for (const s of [settings({ rate: 0 }), settings({ rarity: never })]) {
      expect(of(play(withSettings(s), CRATE.firstMaxSec + 5), 'crateDropped')).toHaveLength(0);
    }
  });

  it('the duration stretches the boosts and the freeze', () => {
    const run = withSettings(settings({ duration: 2 }));
    run.dropLoot('damage', run.player.x, run.player.z);
    run.dropLoot('freeze', run.player.x, run.player.z);
    const events = play(run, DT);
    // One step of it has gone by already.
    expect(run.boosts.damage).toBeCloseTo(SUPPLY_BOOST.damage.sec * 2 - DT, 6);
    expect(run.boosts.freeze).toBeCloseTo(SUPPLY_BOOST.freeze.sec * 2 - DT, 6);
    expect(of(events, 'lootCollected').find((e) => e.kind === 'freeze')?.amount).toBeCloseTo(SUPPLY_BOOST.freeze.sec * 2, 6);
  });
});

/** Drops loot of `kind` on the survivor and steps once. */
function take(run: Run, kind: LootKind): RunEvent[] {
  run.dropLoot(kind, run.player.x + 0.3, run.player.z);
  return play(run, DT);
}

function orbAt(run: Run, x: number, z: number): Orb {
  const orb: Orb = { id: run.nextOrbId++, x, z, prevX: x, prevZ: z, value: 1, vx: 0, vz: 0, magnet: false, vacuum: false, alive: true, age: 0 };
  run.orbs.push(orb);
  return orb;
}

describe('taking the loot', () => {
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

  it('a level-up gives exactly one level, keeps the XP bar, and the cards follow', () => {
    const run = openRun();
    const p = run.player;
    p.xp.xp = 3;
    const need = xpToNext(p.xp.level);
    const events = take(run, 'levelUp');
    expect(p.xp.level).toBe(2);
    expect(p.xp.xp).toBe(3);
    expect(of(events, 'levelUp')).toHaveLength(1);
    expect(of(events, 'lootCollected')[0]?.amount).toBe(1);
    expect(run.tally.xpCollected).toBe(need);
    expect(run.state).toBe('levelup');
  });

  it('damage: its share for its time, then back to normal', () => {
    const { pct, sec } = SUPPLY_BOOST.damage;
    const run = openRun();
    const base = run.player.stats.damage;
    take(run, 'damage');
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + pct), 6);
    expect(run.boosts.damage).toBeGreaterThan(sec - 0.1);
    play(run, sec - 0.2);
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + pct), 6);
    const events = play(run, 0.4);
    expect(run.player.stats.damage).toBeCloseTo(base, 6);
    expect(run.boosts.damage).toBe(0);
    expect(of(events, 'boostEnded')).toEqual([{ type: 'boostEnded', kind: 'damage' }]);
  });

  it('fire rate: its share for its time', () => {
    const { pct, sec } = SUPPLY_BOOST.attackSpeed;
    const run = openRun();
    const base = run.player.stats.fireRate;
    take(run, 'attackSpeed');
    expect(run.player.stats.fireRate).toBeCloseTo(base * (1 + pct), 6);
    expect(run.player.stats.fireInterval).toBeCloseTo(1 / (base * (1 + pct)), 6);
    play(run, sec + 0.2);
    expect(run.player.stats.fireRate).toBeCloseTo(base, 6);
  });

  it('XP boost: every orb is worth more for its time', () => {
    const { pct, sec } = SUPPLY_BOOST.xpGain;
    const run = openRun();
    take(run, 'xpGain');
    expect(run.player.stats.xpGain).toBeCloseTo(1 + pct, 6);
    orbAt(run, run.player.x, run.player.z);
    expect(of(play(run, DT), 'xpCollected')[0]?.value).toBeCloseTo(1 + pct, 6);
    play(run, sec + 0.2);
    expect(run.player.stats.xpGain).toBeCloseTo(1, 6);
  });

  it('the same boost again restarts its clock and does not stack', () => {
    const { pct, sec } = SUPPLY_BOOST.damage;
    const run = openRun();
    const base = run.player.stats.damage;
    take(run, 'damage');
    play(run, 10);
    take(run, 'damage');
    expect(run.player.stats.damage).toBeCloseTo(base * (1 + pct), 6);
    expect(run.boosts.damage).toBeGreaterThan(sec - 0.1);
  });

  it('a boost adds to the upgrade percentages (summed first) and outlives a card pick', () => {
    const { pct } = SUPPLY_BOOST.damage;
    const run = openRun();
    run.applyUpgrade({ kind: 'upgrade', id: 'damage', from: 0, to: 1 });
    take(run, 'damage');
    const expected = computeStats(run.player.levels, { damagePct: pct, attackSpeedPct: 0, xpGainPct: 0 });
    expect(run.player.stats.damage).toBeCloseTo(expected.damage, 6);
    expect(expected.damageBonus).toBeCloseTo(computeStats(run.player.levels).damageBonus + pct, 9);
    run.applyUpgrade({ kind: 'upgrade', id: 'move', from: 0, to: 1 });
    expect(run.player.stats.damage).toBeCloseTo(expected.damage, 6);
  });
});

describe('the magnet', () => {
  it('pulls every orb on the map straight through a building, faster and faster', () => {
    const run = new Run({ seed: 5, aimMode: 'manual', spawning: false, crates: false });
    const p = run.player;
    // Orbs all over the city, as far as its corners, most with walls in between.
    const orbs = [-150, -90, -40, 40, 90, 150].flatMap((x) => [-150, -60, 60, 150].map((z) => orbAt(run, x, z)));
    const first = take(run, 'magnet');
    expect(of(first, 'lootCollected')[0]?.amount).toBe(orbs.length);
    expect(orbs.every((o) => o.vacuum)).toBe(true);
    const far = orbs[0]!;
    let straight = true;
    const ang = Math.atan2(p.x - far.x, p.z - far.z);
    for (let i = 0; i < 60; i++) {
      run.step(DT, IDLE);
      if (Math.abs(Math.atan2(p.x - far.x, p.z - far.z) - ang) > 1e-6) straight = false;
    }
    expect(straight).toBe(true);
    // The XP deals cards on the way: take the first each time.
    const until = run.time + Math.hypot(150, 150) / MAGNET.maxSpeed + 1;
    while (run.time < until) {
      if (run.state === 'levelup') run.choose(0);
      run.step(DT, IDLE);
    }
    expect(run.orbs.filter((o) => o.vacuum)).toHaveLength(0);
    expect(orbs.every((o) => !o.alive)).toBe(true);
  });

  it('leaves an orb dropped later alone, and waits on the ground while no orb is out', () => {
    const run = openRun();
    const p = run.player;
    const idle = run.dropLoot('magnet', p.x, p.z);
    play(run, 0.3);
    expect(idle.alive).toBe(true);
    orbAt(run, p.x + 30, p.z);
    play(run, DT);
    expect(idle.alive).toBe(false);
    const later = orbAt(run, p.x - 30, p.z);
    play(run, 0.5);
    expect(later.vacuum).toBe(false);
    expect(later.x).toBeCloseTo(p.x - 30, 6);
  });
});

describe('the freeze', () => {
  it('stops every zombie where it is: no walking, no blows, no spit; the clock runs on', () => {
    const run = openRun();
    const p = run.player;
    const near = run.spawnEnemy('walker', p.x + 1, p.z);
    const far = run.spawnEnemy('runner', p.x, p.z + 9);
    const spitter = run.spawnEnemy('spitter', p.x - 6, p.z);
    for (const e of [near, far, spitter]) e.emerge = 0;
    take(run, 'freeze');
    const at = [near, far, spitter].map((e) => [e.x, e.z]);
    const hp = p.hp;
    const t0 = run.time;
    const events = play(run, SUPPLY_BOOST.freeze.sec - 0.2);
    expect([near, far, spitter].map((e) => [e.x, e.z])).toEqual(at);
    expect(p.hp).toBe(hp);
    expect(of(events, 'spitFired')).toHaveLength(0);
    expect(run.time).toBeGreaterThan(t0 + SUPPLY_BOOST.freeze.sec - 0.5);
    // Thawed: they come on.
    expect(of(play(run, 0.4), 'boostEnded')).toEqual([{ type: 'boostEnded', kind: 'freeze' }]);
    play(run, 0.5);
    expect(far.z).toBeLessThan(at[1]![1]!);
  });

  it('a frozen zombie can be shot, and is not pushed', () => {
    const run = openRun();
    const p = run.player;
    const e = run.spawnEnemy('tank', p.x, p.z + 4);
    e.emerge = 0;
    take(run, 'freeze');
    const { z } = e;
    play(run, 1, { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: true });
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(e.z).toBe(z);
  });
});

describe('a gun from a crate', () => {
  it('goes into the hands at once when its slot is empty', () => {
    const run = openRun();
    run.dropLoot('gun', run.player.x, run.player.z, 'rifle');
    const events = play(run, DT);
    expect(run.player.weapon).toBe('rifle');
    expect(run.player.levels.rifle).toBe(NEW_GUN_LEVEL);
    expect(run.player.levels.pistol).toBeGreaterThan(0);
    expect(of(events, 'lootCollected')[0]?.gun).toBe('rifle');
    expect(run.state).toBe('playing');
  });

  it('asks first when its slot is full: yes swaps, no leaves it until the survivor comes back', () => {
    for (const answer of [true, false]) {
      const run = openRun();
      run.dropLoot('gun', run.player.x, run.player.z, 'rifle');
      play(run, DT);
      const loot = run.dropLoot('gun', run.player.x, run.player.z, 'minigun');
      play(run, DT);
      expect(run.state).toBe('offer');
      expect(run.offer).toMatchObject({ take: 'minigun', drop: 'rifle' });
      const t = run.time;
      play(run, 1);
      expect(run.time).toBe(t);
      run.answerOffer(answer);
      expect(run.state).toBe('playing');
      expect(run.player.levels.minigun > 0).toBe(answer);
      expect(run.player.levels.rifle > 0).toBe(!answer);
      expect(run.loot.includes(loot)).toBe(!answer);
      play(run, 0.5);
      expect(run.state).toBe('playing');
      if (answer) continue;
      // Away and back: it asks again.
      play(run, 1, { move: { x: 1, z: 0 }, aim: null, fire: false });
      expect(loot.declined).toBe(false);
      play(run, 1.2, { move: { x: -1, z: 0 }, aim: null, fire: false });
      expect(run.state).toBe('offer');
    }
  });

  it('is one the survivor does not own, and none comes once every gun is owned', () => {
    const run = openRun(11);
    for (let i = 0; i < 60; i++) {
      const gun = run.dropLoot('gun', run.player.x + 5, run.player.z).gun;
      expect(gun).not.toBeNull();
      expect(gun).not.toBe('pistol');
    }
    expect(lootChances(LOOT_RARITY, NORMAL_RULES, false).gun).toBe(0);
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
      vacuum: false,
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
