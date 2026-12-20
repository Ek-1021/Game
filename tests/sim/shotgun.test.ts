/**
 * The Combat Shotgun (beta 1.0, Z1): a heavy, very rare pump-action 12 gauge.
 * Eren: fewer rounds than the pistol, slower to fire than the pistol and the
 * rifle, a cone of pellets, a short reach, a long reload one shell at a time
 * (auto aim loads until full; aiming by hand the trigger cuts the loading
 * short and fires the shells already in), and Piercing does not work with it.
 * Its levels raise damage (steeply), pellets and, a little, range (Q3).
 */
import { describe, expect, it } from 'vitest';
import {
  CARD_RARITY,
  NEW_WEAPON_RARITY,
  PISTOL,
  RIFLE,
  RUN,
  SHOTGUN,
  SHOTGUN_LEVELS,
  WEAPONS,
} from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { computeStats, gunMaxLevel, initialLevels, weaponBonus, type UpgradeLevels } from '../../src/sim/stats';
import { availableUpgrades, cardRarity } from '../../src/sim/upgrades';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
/** Aimed the way the survivor faces at the start (−Z), so the gun has no turning to do. */
const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true };
const HOLD: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: false };
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

function shotgunRun(aimMode: 'auto' | 'manual' = 'manual'): Run {
  const run = new Run({ seed: 1, aimMode, spawning: false, crates: false, chunks: chunksWith([]) });
  run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1 });
  run.drainEvents();
  return run;
}

function play(run: Run, sec: number, input: InputState): RunEvent[] {
  const out: RunEvent[] = [];
  for (let i = 0, n = Math.round(sec / DT); i < n; i++) {
    run.step(DT, input);
    out.push(...run.drainEvents());
  }
  return out;
}

const count = (events: RunEvent[], type: RunEvent['type']) => events.filter((e) => e.type === type).length;

describe('the Combat Shotgun: its values', () => {
  it('is a heavy gun, very rare, with fewer rounds than the pistol and a slower fire than both guns', () => {
    expect(SHOTGUN.slot).toBe('heavy');
    expect(NEW_WEAPON_RARITY.shotgun).toBe('veryRare');
    expect(cardRarity({ kind: 'weapon', id: 'shotgun', level: 1 })).toBe('veryRare');
    expect(SHOTGUN.magazine).toBe(8);
    expect(SHOTGUN.magazine).toBeLessThan(PISTOL.magazine);
    expect(SHOTGUN.fireRate).toBeLessThan(PISTOL.fireRate);
    expect(SHOTGUN.fireRate).toBeLessThan(RIFLE.fireRate);
  });

  it('reaches less far than the pistol and the rifle, even at level 10', () => {
    expect(SHOTGUN.range).toBeLessThan(PISTOL.range);
    const top = computeStats(levelsWith({ shotgun: 10 }), undefined, 'shotgun');
    expect(top.range).toBeLessThan(PISTOL.range);
  });

  it('fires 9 pellets of 00 buckshot over a cone, loaded shell by shell, and Piercing works with it (beta 1.1, A1)', () => {
    expect(SHOTGUN.pellets).toBe(9);
    expect(SHOTGUN.spreadDeg).toBeGreaterThan(0);
    expect(SHOTGUN.reload).toBe('shells');
    // Eren changed his mind (A1): "Başta olmasın demiştim ama fikir değiştirdim, artık olsun."
    expect(SHOTGUN.highCaliber).toBe(true);
    expect(computeStats(levelsWith({ shotgun: 1, piercing: 5 }), undefined, 'shotgun').pierce).toBe(5);
  });
});

describe('the Combat Shotgun: its levels (Q3)', () => {
  it('goes to level 10 on its own level card', () => {
    expect(SHOTGUN_LEVELS).toHaveLength(9);
    expect(gunMaxLevel('shotgun')).toBe(10);
    expect(CARD_RARITY.shotgun).toBeDefined();
    expect(availableUpgrades(levelsWith({ shotgun: 1 }))).toContain('shotgun');
    expect(availableUpgrades(levelsWith({ shotgun: 10 }))).not.toContain('shotgun');
    expect(availableUpgrades(levelsWith({}))).not.toContain('shotgun');
  });

  it('raises damage by a bigger step each level, adds pellets and a little range, and no fire rate', () => {
    for (let i = 1; i < SHOTGUN_LEVELS.length; i++) {
      expect(SHOTGUN_LEVELS[i]!.damagePct).toBeGreaterThanOrEqual(SHOTGUN_LEVELS[i - 1]!.damagePct);
    }
    const top = weaponBonus('shotgun', 10);
    expect(top.attackSpeedPct).toBe(0);
    expect(top.pellets).toBeGreaterThan(0);
    // "Maksimumda bile menzili çok artmasın": no more than a tenth.
    expect(top.rangePct).toBeGreaterThan(0);
    expect(top.rangePct).toBeLessThanOrEqual(0.1);
    // A steeper damage curve than the rifle's.
    expect(top.damagePct).toBeGreaterThan(weaponBonus('rifle', 10).damagePct);
    const s = computeStats(levelsWith({ shotgun: 10 }), undefined, 'shotgun');
    expect(s.pellets).toBe(SHOTGUN.pellets + top.pellets);
    expect(s.damage).toBeCloseTo(SHOTGUN.damage * (1 + top.damagePct), 9);
  });
});

describe('the Combat Shotgun: a shot', () => {
  it('sends all its pellets out at once, spread over the cone, as one shot', () => {
    const run = shotgunRun();
    const events = play(run, DT, FIRE);
    expect(count(events, 'shot')).toBe(1);
    expect(run.tally.shotsFired).toBe(1);
    expect(run.bullets).toHaveLength(SHOTGUN.pellets);
    const half = (SHOTGUN.spreadDeg * Math.PI) / 360;
    const angles = run.bullets.map((b) => Math.atan2(b.dirX, -b.dirZ));
    for (const a of angles) expect(Math.abs(a)).toBeLessThanOrEqual(half + 1e-9);
    // They cover the cone: the outermost pellets are near its edges.
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(half);
    // One shot shared by every pellet, its push shared among them.
    const shot = run.bullets[0]!.shot;
    for (const b of run.bullets) {
      expect(b.shot).toBe(shot);
      expect(b.knockback).toBeCloseTo(SHOTGUN.knockback / SHOTGUN.pellets, 12);
      expect(b.range).toBeCloseTo(SHOTGUN.range, 9);
    }
  });

  it('counts a shot whose pellets struck several zombies as one hit, so accuracy stays within 100%', () => {
    const run = shotgunRun();
    const { x, z } = run.player;
    for (const dx of [-0.6, 0, 0.6]) run.spawnEnemy('walker', x + dx, z - 3).speed = 0;
    play(run, 0.3, FIRE);
    expect(run.tally.shotsFired).toBe(1);
    expect(run.tally.hits).toBe(1);
  });

  it('lands every pellet on a zombie up close, pushing it as hard as the whole shot', () => {
    const run = shotgunRun();
    const e = run.spawnEnemy('walker', run.player.x, run.player.z - 1);
    e.speed = 0;
    e.hp = e.maxHp = 1e6;
    const events = play(run, 0.2, FIRE);
    const hits = events.filter((h) => h.type === 'bulletHit' && h.enemyId === e.id);
    expect(hits).toHaveLength(SHOTGUN.pellets);
    // The push of the pellets that struck adds up to one whole shot's: three pistol rounds'.
    expect((SHOTGUN.knockback / SHOTGUN.pellets) * hits.length).toBeCloseTo(SHOTGUN.knockback, 9);
    expect(SHOTGUN.knockback / PISTOL.knockback).toBeCloseTo(3, 9);
  });
});

describe('the Combat Shotgun: loading shell by shell', () => {
  it('starts loading when the tube is empty, one shell every half second, until full', () => {
    const run = shotgunRun();
    const p = run.player;
    const fired = play(run, (SHOTGUN.magazine - 1) / SHOTGUN.fireRate + 0.05, FIRE);
    expect(count(fired, 'shot')).toBe(SHOTGUN.magazine);
    expect(p.ammo).toBe(0);
    expect(fired.filter((e) => e.type === 'reloadStart')).toEqual([
      { type: 'reloadStart', sec: SHOTGUN.reloadSec * SHOTGUN.magazine, weapon: 'shotgun' },
    ]);
    const half = play(run, SHOTGUN.reloadSec * 3 + 0.02, HOLD);
    expect(count(half, 'shellLoaded')).toBe(3);
    expect(p.ammo).toBe(3);
    const rest = play(run, SHOTGUN.reloadSec * 5 + 0.05, HOLD);
    expect(count(rest, 'shellLoaded')).toBe(5);
    expect(count(rest, 'reloadEnd')).toBe(1);
    expect(p.ammo).toBe(SHOTGUN.magazine);
    expect(p.reloadLeft).toBe(0);
  });

  it('aiming by hand, the trigger cuts the loading short and fires the shells already in', () => {
    const run = shotgunRun('manual');
    const p = run.player;
    play(run, (SHOTGUN.magazine - 1) / SHOTGUN.fireRate + 0.05, FIRE);
    play(run, SHOTGUN.reloadSec * 3 + 0.02, HOLD);
    expect(p.ammo).toBe(3);
    const after = play(run, 0.05, FIRE);
    expect(count(after, 'reloadEnd')).toBe(1);
    expect(count(after, 'shot')).toBe(1);
    expect(p.ammo).toBe(2);
    expect(p.reloadLeft).toBe(0);
  });

  it('aiming by hand, the trigger does nothing while no shell is in yet', () => {
    const run = shotgunRun('manual');
    play(run, (SHOTGUN.magazine - 1) / SHOTGUN.fireRate + 0.05, FIRE);
    const during = play(run, SHOTGUN.reloadSec - 0.1, FIRE);
    expect(count(during, 'shot')).toBe(0);
    expect(run.player.reloadLeft).toBeGreaterThan(0);
  });

  it('with auto aim it loads until full before it fires again, even with a zombie in reach', () => {
    const run = shotgunRun('auto');
    const p = run.player;
    p.ammo = 1;
    const e = run.spawnEnemy('walker', p.x, p.z - 4);
    e.speed = 0;
    e.hp = e.maxHp = 1e6;
    play(run, 0.5, HOLD);
    expect(p.ammo).toBe(0);
    const loading = play(run, SHOTGUN.reloadSec * (SHOTGUN.magazine - 1), HOLD);
    expect(count(loading, 'shot')).toBe(0);
    const full = play(run, SHOTGUN.reloadSec * 1.5, HOLD);
    expect(count(full, 'reloadEnd')).toBe(1);
    expect(count(full, 'shot')).toBeGreaterThan(0);
  });

  it('is put on the back like the rifle, keeping its shells', () => {
    expect(WEAPONS.shotgun.slot).toBe(WEAPONS.rifle.slot);
    const run = shotgunRun();
    play(run, DT, FIRE);
    expect(run.player.ammo).toBe(SHOTGUN.magazine - 1);
    run.switchWeapon('pistol');
    run.switchWeapon('shotgun');
    expect(run.player.ammo).toBe(SHOTGUN.magazine - 1);
  });
});
