/**
 * The guns of beta 1.2 in play: the rocket launcher's burst and the Napalm
 * Rocket's fire (B3), the flamethrower's scorch and burn (B4), the sniper's
 * own piercing and its limit, and Explosive Bullets (B1), the minigun's
 * rounds (B2). Nothing they fire ever harms the soldier.
 */
import { describe, expect, it } from 'vitest';
import {
  EXPLOSIVE_BULLETS,
  FLAMETHROWER,
  MINIGUN,
  NAPALM,
  PIERCE,
  ROCKET,
  RUN,
  SNIPER,
  WEAPONS,
  type WeaponId,
} from '../../src/config/balance';
import type { Enemy } from '../../src/sim/entities';
import type { RunEvent } from '../../src/sim/events';
import { burstShare } from '../../src/sim/fire-sim';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { computeStats, initialLevels, pierceOf, type UpgradeLevels } from '../../src/sim/stats';
import { damageAt } from '../../src/sim/weapon-sim';
import { AT, BUILDING, chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const EAST: InputState = { move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, fire: true };
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

/** A run on an empty plaza with `gun` in the hands at `level`, crits off, the soldier at AT facing east. */
function armed(gun: WeaponId, level = 1, chunks = chunksWith([])): Run {
  const run = new Run({ seed: 4, aimMode: 'manual', spawning: false, crates: false, chunks });
  const p = run.player;
  p.x = p.prevX = AT.x;
  p.z = p.prevZ = AT.z;
  if (gun !== 'pistol') run.cheatGun(gun);
  for (let l = 1; l < level; l++) run.applyUpgrade({ kind: 'upgrade', id: gun, from: l, to: l + 1 });
  // A crit would double a blow at random: off, so each blow can be measured.
  run.cheatStep('crit', -1);
  expect(p.weapon).toBe(gun);
  expect(p.stats.critChance).toBe(0);
  return run;
}

/** A zombie standing still at (dx, dz) from the soldier, with health to spare unless `hp` says otherwise. */
function stand(run: Run, dx: number, dz = 0, kind: Enemy['kind'] = 'walker', hp = 1e6): Enemy {
  const e = run.spawnEnemy(kind, AT.x + dx, AT.z + dz);
  e.speed = 0;
  e.hp = e.maxHp = hp;
  return e;
}

/** Steps the run, firing east until `shots` shots are out (or `steps` steps pass); returns every event. */
function fire(run: Run, shots: number, steps = 600): RunEvent[] {
  const events: RunEvent[] = [];
  let fired = 0;
  for (let i = 0; i < steps; i++) {
    run.step(DT, fired < shots ? EAST : IDLE);
    for (const ev of run.drainEvents()) {
      events.push(ev);
      if (ev.type === 'shot') fired++;
    }
  }
  return events;
}

const lost = (e: Enemy) => e.maxHp - e.hp;

describe('the rocket launcher (B3)', () => {
  it('bursts on the first zombie it strikes; the burst strikes all round it, less towards its edge, and never the soldier', () => {
    const run = armed('rocket');
    const first = stand(run, 6);
    const beside = stand(run, 6, 1.5);
    const far = stand(run, 6 + ROCKET.blast.radius + 2);
    // Where they stood when the burst struck (it pushes them away after).
    const at = (e: Enemy) => ({ x: e.x, z: e.z });
    const firstAt = at(first);
    const besideAt = at(beside);
    const hp = run.player.hp;
    const events = fire(run, 1, 120);
    const blasts = events.filter((e) => e.type === 'blast');
    expect(blasts).toHaveLength(1);
    const b = blasts[0]!;
    if (b.type !== 'blast') throw new Error('not a blast');
    expect(b.source).toBe('rocket');
    expect(b.radius).toBeCloseTo(ROCKET.blast.radius, 9);
    expect(b.hits).toBe(2);
    // It burst where the first zombie stood (at its edge, the way the rocket came: its radius and the rocket's).
    expect(Math.hypot(b.x - firstAt.x, b.z - firstAt.z)).toBeLessThanOrEqual(first.radius + 0.15 + 1e-6);
    const flown = events.find((e) => e.type === 'shot');
    if (!flown || flown.type !== 'shot') throw new Error('no shot');
    const dmg = ROCKET.damage;
    expect(lost(first)).toBeCloseTo(dmg * burstShare(ROCKET.blast, Math.hypot(firstAt.x - b.x, firstAt.z - b.z)), 0);
    expect(lost(beside)).toBeCloseTo(dmg * burstShare(ROCKET.blast, Math.hypot(besideAt.x - b.x, besideAt.z - b.z)), 0);
    expect(lost(beside)).toBeLessThan(lost(first));
    expect(lost(far)).toBe(0);
    expect(run.player.hp).toBe(hp);
    // One rocket in the tube: the reload starts with the shot.
    expect(events.some((e) => e.type === 'reloadStart')).toBe(true);
  });

  it('loses no damage on its way, however far it flew (Eren)', () => {
    const middle = (dist: number): number => {
      const run = armed('rocket');
      const e = stand(run, dist);
      const [x, z] = [e.x, e.z];
      const b = fire(run, 1, 120).find((ev) => ev.type === 'blast');
      if (!b || b.type !== 'blast') throw new Error('no blast');
      return lost(e) / burstShare(ROCKET.blast, Math.hypot(x - b.x, z - b.z));
    };
    expect(middle(3)).toBeCloseTo(ROCKET.damage, 0);
    expect(middle(ROCKET.range - 0.5)).toBeCloseTo(ROCKET.damage, 0);
  });

  it('bursts at the end of its range when it strikes nothing, and on a wall', () => {
    const open = armed('rocket');
    const ev = fire(open, 1, 120).find((e) => e.type === 'blast');
    if (!ev || ev.type !== 'blast') throw new Error('no blast');
    expect(ev.x - AT.x).toBeCloseTo(ROCKET.range + 0.2, 1);
    // A building 6 m east: the rocket bursts on its wall.
    const walled = armed('rocket', 1, chunksWith([], [{ ...BUILDING, x: AT.x + 6 + BUILDING.w / 2, z: AT.z }]));
    const hit = fire(walled, 1, 120).find((e) => e.type === 'blast');
    if (!hit || hit.type !== 'blast') throw new Error('no blast');
    expect(hit.x - AT.x).toBeLessThan(6.5);
  });

  it('bursts on a Tank too (a rocket passes through nothing)', () => {
    const run = armed('rocket');
    const tank = stand(run, 5, 0, 'tank');
    const behind = stand(run, 5 + ROCKET.blast.radius + 1.5);
    fire(run, 1, 120);
    expect(lost(tank)).toBeGreaterThan(0);
    expect(lost(behind)).toBe(0);
  });

  it('grows its damage and its burst with its levels, nothing else', () => {
    const at = (lv: number) => computeStats({ ...initialLevels(), rocket: lv }, undefined, 'rocket');
    const one = at(1);
    const ten = at(10);
    expect(ten.blast!.radius / one.blast!.radius).toBeCloseTo(1.6, 9);
    expect(ten.damage / one.damage).toBeCloseTo(5, 9);
    expect(ten.fireRate).toBe(one.fireRate);
    expect(ten.range).toBe(one.range);
    expect(ten.magazine).toBe(1);
  });
});

describe('the Napalm Rocket (B3)', () => {
  it('leaves fire over the burst for its seconds, biting each zombie in it a tenth of the rocket every half second', () => {
    const run = armed('rocket');
    run.cheatAttachment('napalm');
    const first = stand(run, 6);
    const events = fire(run, 1, 60);
    const fireEv = events.find((e) => e.type === 'fireStarted');
    if (!fireEv || fireEv.type !== 'fireStarted') throw new Error('no fire');
    expect(fireEv.radius).toBeCloseTo(ROCKET.blast.radius, 9);
    expect(run.fires).toHaveLength(1);
    // A zombie that walks into the fire before its first bite (the burst does not push it out).
    expect(run.fires[0]!.left).toBeGreaterThan(NAPALM.sec - NAPALM.tickSec);
    const inFire = stand(run, fireEv.x - AT.x + 0.8, fireEv.z - AT.z);
    const afterBlast = lost(inFire);
    const bites: RunEvent[] = [];
    for (let i = 0; i < Math.round((NAPALM.sec + 1) / DT); i++) {
      run.step(DT, IDLE);
      bites.push(...run.drainEvents().filter((e) => e.type === 'burnTick' && e.enemyId === inFire.id));
    }
    expect(bites).toHaveLength(NAPALM.sec / NAPALM.tickSec);
    expect(lost(inFire) - afterBlast).toBeCloseTo((NAPALM.sec / NAPALM.tickSec) * NAPALM.tickShare * ROCKET.damage, 6);
    expect(run.fires).toHaveLength(0);
    expect(lost(first)).toBeGreaterThan(0);
  });

  it('is only in force for the rocket launcher in the hands', () => {
    const s = computeStats({ ...initialLevels(), rocket: 1 }, undefined, 'rocket', undefined, false, {
      dualPistols: false,
      militaryDrum: false,
      speedloader: false,
      revive: false,
      explosiveBullets: false,
      napalm: true,
    });
    expect(s.napalm).toEqual({ sec: NAPALM.sec, tickSec: NAPALM.tickSec, tickDamage: ROCKET.damage * NAPALM.tickShare });
    expect(computeStats({ ...initialLevels(), rocket: 1 }, undefined, 'pistol').napalm).toBeNull();
  });
});

describe('attachments grow with the damage of their gun (Eren)', () => {
  const none = { dualPistols: false, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false };

  it('the napalm fire bites harder with the Damage card, the launcher’s level and a crate’s boost', () => {
    const bite = (up: Partial<ReturnType<typeof initialLevels>>, boost = 0) => {
      const s = computeStats({ ...initialLevels(), rocket: 1, ...up }, { damagePct: boost, attackSpeedPct: 0, xpGainPct: 0 }, 'rocket', undefined, false, { ...none, napalm: true });
      expect(s.napalm!.tickDamage).toBeCloseTo(s.damage * NAPALM.tickShare, 9);
      return s.napalm!.tickDamage;
    };
    const plain = bite({});
    expect(bite({ damage: 5 })).toBeGreaterThan(plain);
    expect(bite({ rocket: 5 })).toBeGreaterThan(plain);
    expect(bite({}, 0.5)).toBeCloseTo(plain * 1.5, 9);
  });
});

describe('the flamethrower (B4)', () => {
  it('scorches every zombie in its cone once a burst, however many puffs reach it, and not beyond its reach', () => {
    const run = armed('flamethrower');
    const a = stand(run, 2);
    const b = stand(run, 3, 0.4);
    const c = stand(run, 3, -0.4);
    const out = stand(run, FLAMETHROWER.range + 1.5);
    const events = fire(run, 1, 40);
    for (const e of [a, b, c]) expect(events.filter((ev) => ev.type === 'scorched' && ev.enemyId === e.id)).toHaveLength(1);
    expect(lost(out)).toBe(0);
    const ev = events.find((x) => x.type === 'scorched' && x.enemyId === a.id);
    if (!ev || ev.type !== 'scorched') throw new Error('no scorch');
    // The burst's damage, less with the distance it flew (Z7).
    expect(ev.damage).toBeLessThanOrEqual(FLAMETHROWER.damage);
    expect(ev.damage).toBeGreaterThan(FLAMETHROWER.damage * 0.85);
    // One burst burns one shot's fuel.
    expect(run.player.ammo).toBe(FLAMETHROWER.magazine - 1);
  });

  it('is stopped by a wall', () => {
    const run = armed('flamethrower', 1, chunksWith([], [{ ...BUILDING, x: AT.x + 2 + BUILDING.w / 2, z: AT.z }]));
    const behind = run.spawnEnemy('walker', AT.x + 2 + BUILDING.w + 1, AT.z);
    behind.speed = 0;
    fire(run, 1, 40);
    expect(behind.hp).toBe(behind.maxHp);
  });

  it('sets what it scorches burning: a fifth of the burst every half second for 3 s, then no more', () => {
    const run = armed('flamethrower');
    const e = stand(run, 2);
    const events = fire(run, 1, Math.round(5 / DT));
    const scorch = events.find((x) => x.type === 'scorched');
    if (!scorch || scorch.type !== 'scorched') throw new Error('no scorch');
    const ticks = events.filter((x) => x.type === 'burnTick' && x.enemyId === e.id);
    const f = FLAMETHROWER.flame;
    expect(ticks).toHaveLength(f.burnSec / f.burnTickSec);
    for (const t of ticks) if (t.type === 'burnTick') expect(t.damage).toBeCloseTo(FLAMETHROWER.damage * f.burnTickShare, 9);
    expect(e.burnLeft).toBe(0);
    expect(lost(e)).toBeCloseTo(scorch.damage + ticks.length * FLAMETHROWER.damage * f.burnTickShare, 6);
  });

  it('does not stack burning: a new scorch starts the burn again, at the larger bite, never two bites at once', () => {
    const run = armed('flamethrower');
    const e = stand(run, 2);
    // Three bursts half a second apart, then nothing: steps logged with the burn's bites.
    const bites: number[] = [];
    const scorches: number[] = [];
    let fired = 0;
    for (let i = 0; i < Math.round(6 / DT); i++) {
      run.step(DT, fired < 3 ? EAST : IDLE);
      for (const ev of run.drainEvents()) {
        if (ev.type === 'shot') fired++;
        if (ev.type === 'scorched' && ev.enemyId === e.id) scorches.push(i);
        if (ev.type === 'burnTick' && ev.enemyId === e.id) {
          bites.push(i);
          expect(ev.damage).toBeCloseTo(FLAMETHROWER.damage * FLAMETHROWER.flame.burnTickShare, 9);
        }
      }
    }
    expect(scorches).toHaveLength(3);
    const f = FLAMETHROWER.flame;
    const every = Math.round(f.burnTickSec / DT);
    // One bite every half second from the first scorch, never two together, until 3 s past the last scorch.
    expect(new Set(bites).size).toBe(bites.length);
    for (let k = 0; k < bites.length; k++) expect(bites[k]! - scorches[0]!).toBeCloseTo((k + 1) * every, -0.5);
    const last = scorches[2]!;
    expect(bites.at(-1)! - last).toBeLessThanOrEqual(Math.round(f.burnSec / DT) + 1);
    expect(bites.at(-1)! - last).toBeGreaterThan(Math.round((f.burnSec - f.burnTickSec) / DT));
  });

  it('holds 18 litres: its magazine counts bursts, each burns a tenth of a litre', () => {
    const s = computeStats({ ...initialLevels(), flamethrower: 1 }, undefined, 'flamethrower');
    expect(s.magazine * s.fuelPerShot).toBeCloseTo(18, 9);
    expect(s.projectile).toBe('flame');
    expect(s.pierce).toBe(0);
  });
});

describe('the sniper (B1)', () => {
  const lv = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

  it('passes through one zombie at level 1 and one more each level, ten at level 10', () => {
    for (let l = 1; l <= 10; l++) expect(computeStats(lv({ sniper: l }), undefined, 'sniper').pierce).toBe(l);
  });

  it('adds the Piercing card to its own, up to ten; each zombie past ten adds 10% damage instead', () => {
    const base = computeStats(lv({ sniper: 5 }), undefined, 'sniper');
    const five = computeStats(lv({ sniper: 5, piercing: 5 }), undefined, 'sniper');
    expect(five.pierce).toBe(PIERCE.max);
    expect(five.damage).toBeCloseTo(base.damage, 9);
    const six = computeStats(lv({ sniper: 5, piercing: 6 }), undefined, 'sniper');
    expect(six.pierce).toBe(PIERCE.max);
    expect(six.damageBonus - base.damageBonus).toBeCloseTo(PIERCE.overflowDamagePct, 12);
    const all = computeStats(lv({ sniper: 10, piercing: 10 }), undefined, 'sniper');
    expect(pierceOf('sniper', lv({ sniper: 10, piercing: 10 }))).toEqual({ pierce: 10, own: 10, card: 10, overflow: 10 });
    expect(all.damageBonus).toBeCloseTo(computeStats(lv({ sniper: 10 }), undefined, 'sniper').damageBonus + 1, 12);
  });

  it('flies its round through as many zombies as its piercing, a Tank stopping it', () => {
    const run = armed('sniper', 3);
    const row = [3, 5, 7, 9, 11].map((d) => stand(run, d));
    fire(run, 1, 60);
    expect(row.map((e) => lost(e) > 0)).toEqual([true, true, true, true, false]);
    const tanked = armed('sniper', 3);
    const t = [stand(tanked, 3), stand(tanked, 5, 0, 'tank'), stand(tanked, 7)];
    fire(tanked, 1, 60);
    expect(t.map((e) => lost(e) > 0)).toEqual([true, true, false]);
  });

  it('with Explosive Bullets, a zombie its round kills bursts round it, and only the round’s kills burst', () => {
    const run = armed('sniper');
    run.cheatAttachment('explosiveBullets');
    const weak = stand(run, 4, 0, 'walker', 1);
    const near = stand(run, 4, 1.2, 'walker', 1);
    const tough = stand(run, 4, -1.5);
    const events = fire(run, 1, 60);
    const blasts = events.filter((e) => e.type === 'blast');
    // The weak zombie the round killed burst; the one its burst killed did not.
    expect(blasts).toHaveLength(1);
    expect(near.alive).toBe(false);
    expect(weak.alive).toBe(false);
    const b = blasts[0]!;
    if (b.type !== 'blast') throw new Error('not a blast');
    expect(b.source).toBe('explosive');
    expect(b.radius).toBe(EXPLOSIVE_BULLETS.blast.radius);
    const blow = damageAt({ damage: SNIPER.damage, traveled: 4 - weak.radius - 0.2, range: SNIPER.range });
    expect(lost(tough)).toBeCloseTo(blow * EXPLOSIVE_BULLETS.damageShare * burstShare(EXPLOSIVE_BULLETS.blast, 1.5), 0);
  });
});

describe('the minigun (B2) and which guns pierce', () => {
  it('fires eleven small rounds a second from a 500-round belt', () => {
    const run = armed('minigun');
    stand(run, 5);
    // Once it has turned onto the target, a second of firing.
    const steps: number[] = [];
    for (let i = 0; i < 180; i++) {
      run.step(DT, EAST);
      for (const ev of run.drainEvents()) if (ev.type === 'shot') steps.push(i);
    }
    const first = steps[0]!;
    const inSecond = steps.filter((i) => i >= first && i < first + 60).length;
    expect(inSecond).toBeGreaterThanOrEqual(Math.floor(MINIGUN.fireRate));
    expect(inSecond).toBeLessThanOrEqual(Math.ceil(MINIGUN.fireRate));
    expect(run.player.ammo).toBe(MINIGUN.magazine - steps.length);
  });

  it('lets the Piercing card through the sniper, the minigun, the rifle and the shotgun, never the pistol, the rocket launcher or the flamethrower', () => {
    const owning = (g: WeaponId) => ({ ...initialLevels(), [g]: Math.max(1, initialLevels()[g]), piercing: 3 });
    const pierces = (g: WeaponId) => computeStats(owning(g), undefined, g).pierce;
    expect(pierces('minigun')).toBe(3);
    expect(pierces('rifle')).toBe(3);
    expect(pierces('shotgun')).toBe(3);
    expect(pierces('sniper')).toBe(4);
    expect(pierces('pistol')).toBe(0);
    expect(pierces('rocket')).toBe(0);
    expect(pierces('flamethrower')).toBe(0);
    expect(WEAPONS.rocket.highCaliber || WEAPONS.flamethrower.highCaliber).toBe(false);
  });
});
