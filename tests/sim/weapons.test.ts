/**
 * The Assault Rifle (U3): a rifle offered on an upgrade card that replaces the
 * pistol. Golden rule from Eren: the rifle beats the pistol in every way
 * (damage, fire rate, range, ...) at every level; only its reload is a
 * little slower: at the same level, it is ahead on every value. Each gun
 * levels up on its own (W1, replacing ruling U3-1): the rifle starts at level
 * 1 however far the pistol got, and only the gun in the hands fires.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_UPGRADE_LEVEL,
  NEW_GUN_LEVEL,
  PISTOL,
  PISTOL_LEVELS,
  RIFLE,
  RIFLE_LEVELS,
  NEW_GUN_UNLOCK,
  RUN,
  WEAPONS,
} from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { xpToNext } from '../../src/sim/leveling';
import { Run } from '../../src/sim/run';
import { activeWeapon, computeStats, initialLevels, type UpgradeLevels } from '../../src/sim/stats';
import { applyChoice, rollChoices, type UpgradeChoice } from '../../src/sim/upgrades';
import { updateBullets } from '../../src/sim/weapon-sim';
import { AT, chunksWith } from './prop-scene';
import { round } from './round';

const DT = RUN.fixedDt;
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });
const dps = (s: { damage: number; fireRate: number }) => s.damage * s.fireRate;

describe('Assault Rifle values', () => {
  it('is set up as planned: 14 damage, 2.6 shots/s, 12 m, 44 m/s, 30 rounds, 1.6 s reload', () => {
    expect(RIFLE.damage).toBe(14);
    expect(RIFLE.fireRate).toBe(2.6);
    expect(RIFLE.range).toBe(12);
    expect(RIFLE.bulletSpeed).toBe(44);
    expect(RIFLE.magazine).toBe(30);
    expect(RIFLE.reloadSec).toBe(1.6);
    expect(WEAPONS.rifle).toBe(RIFLE);
    expect(WEAPONS.pistol).toBe(PISTOL);
  });

  it('gives 1.5 times the pistol percentages at every level', () => {
    expect(RIFLE_LEVELS).toHaveLength(PISTOL_LEVELS.length);
    RIFLE_LEVELS.forEach((row, i) => {
      const p = PISTOL_LEVELS[i] as { damagePct: number; attackSpeedPct: number };
      expect(row.damagePct).toBeCloseTo(p.damagePct * 1.5, 10);
      expect(row.attackSpeedPct).toBeCloseTo(p.attackSpeedPct * 1.5, 10);
    });
  });

  it('reloads only a little slower than the pistol', () => {
    expect(RIFLE.reloadSec).toBeGreaterThan(PISTOL.reloadSec);
    expect(RIFLE.reloadSec - PISTOL.reloadSec).toBeLessThanOrEqual(0.25);
  });
});

describe('the golden rule: the rifle beats the pistol at every level', () => {
  const passives: Partial<UpgradeLevels>[] = [{}, { damage: 5, attackSpeed: 5 }, { damage: 10, attackSpeed: 10, hp: 10, move: 10 }];
  for (let lv = 1; lv <= MAX_UPGRADE_LEVEL; lv++) {
    it(`level ${lv}`, () => {
      for (const extra of passives) {
        const pistol = computeStats(levelsWith({ ...extra, pistol: lv }));
        const rifle = computeStats(levelsWith({ ...extra, pistol: lv, rifle: lv }));
        expect(rifle.weapon).toBe('rifle');
        expect(pistol.weapon).toBe('pistol');
        expect(rifle.damage).toBeGreaterThan(pistol.damage);
        expect(rifle.fireRate).toBeGreaterThan(pistol.fireRate);
        expect(dps(rifle)).toBeGreaterThan(dps(pistol));
        expect(rifle.range).toBeGreaterThan(pistol.range);
        expect(rifle.bulletSpeed).toBeGreaterThan(pistol.bulletSpeed);
        expect(rifle.magazine).toBeGreaterThan(pistol.magazine);
        // Level 1 is the gun's base value: neither gun has a level bonus yet.
        if (lv >= 2) {
          expect(rifle.damageBonus).toBeGreaterThan(pistol.damageBonus);
          expect(rifle.attackSpeedBonus).toBeGreaterThan(pistol.attackSpeedBonus);
        }
      }
    });
  }

  it('each rifle level adds more than the same pistol level', () => {
    for (let lv = 2; lv <= MAX_UPGRADE_LEVEL; lv++) {
      const p0 = computeStats(levelsWith({ pistol: lv - 1 }));
      const p1 = computeStats(levelsWith({ pistol: lv }));
      const r0 = computeStats(levelsWith({ pistol: 1, rifle: lv - 1 }));
      const r1 = computeStats(levelsWith({ pistol: 1, rifle: lv }));
      expect(r1.damageBonus - r0.damageBonus).toBeGreaterThan(p1.damageBonus - p0.damageBonus);
      expect(r1.attackSpeedBonus - r0.attackSpeedBonus).toBeGreaterThan(p1.attackSpeedBonus - p0.attackSpeedBonus);
    }
  });
});

describe('which weapon is in the hands', () => {
  it('is the pistol at the start and the rifle once it is taken', () => {
    expect(activeWeapon(initialLevels())).toBe('pistol');
    expect(initialLevels().rifle).toBe(0);
    expect(activeWeapon(levelsWith({ pistol: 6, rifle: 6 }))).toBe('rifle');
  });

  it('uses the rifle values once it is in the hands', () => {
    const s = computeStats(levelsWith({ rifle: 1 }));
    expect(s.damage).toBeCloseTo(RIFLE.damage, 10);
    expect(s.fireRate).toBeCloseTo(RIFLE.fireRate, 10);
    expect(s.range).toBe(RIFLE.range);
    expect(s.bulletSpeed).toBe(RIFLE.bulletSpeed);
    expect(s.magazine).toBe(RIFLE.magazine);
    expect(s.reloadSec).toBe(RIFLE.reloadSec);
  });

  it('uses the pistol values before', () => {
    const s = computeStats(initialLevels());
    expect(s.range).toBe(PISTOL.range);
    expect(s.bulletSpeed).toBe(PISTOL.bulletSpeed);
  });
});

describe('the rifle card', () => {
  const weaponCards = (levels: UpgradeLevels, playerLevel: number, seeds = 300) => {
    const out: UpgradeChoice[] = [];
    for (let seed = 0; seed < seeds; seed++) {
      for (const c of rollChoices(levels, new Rng(seed), { playerLevel })) if (c.kind === 'weapon' && c.id === 'rifle') out.push(c);
    }
    return out;
  };

  it(`never shows before player level ${NEW_GUN_UNLOCK.minPlayerLevel}`, () => {
    expect(weaponCards(levelsWith({ pistol: 3 }), NEW_GUN_UNLOCK.minPlayerLevel - 1)).toHaveLength(0);
    expect(weaponCards(levelsWith({ pistol: 3 }), 1)).toHaveLength(0);
  });

  it('shows from that level on, always at level 1 whatever the pistol level (W1)', () => {
    for (const pistol of [1, 3, 10]) {
      const cards = weaponCards(levelsWith({ pistol }), NEW_GUN_UNLOCK.minPlayerLevel);
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) expect(c).toEqual({ kind: 'weapon', id: 'rifle', level: NEW_GUN_LEVEL });
    }
    expect(NEW_GUN_LEVEL).toBe(1);
  });

  it('is gone once the rifle is taken; the rifle then gets its upgrade cards, as the pistol still does (Y1)', () => {
    const levels = levelsWith({ pistol: 3, rifle: 3 });
    let rifleUpgrades = 0;
    for (let seed = 0; seed < 300; seed++) {
      for (const c of rollChoices(levels, new Rng(seed), { playerLevel: 9 })) {
        // Its slot is taken by the rifle itself: only another heavy gun can come, to replace it (Z3).
        if (c.kind === 'weapon') {
          expect(c.id).not.toBe('rifle');
          expect(c).toMatchObject({ replaces: 'rifle' });
        }
        if (c.kind === 'upgrade' && c.id === 'rifle') {
          expect([c.from, c.to]).toEqual([3, 4]);
          rifleUpgrades++;
        }
      }
    }
    expect(rifleUpgrades).toBeGreaterThan(0);
  });

  it('no rifle upgrade card shows before the rifle is taken', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const c of rollChoices(levelsWith({ pistol: 4 }), new Rng(seed), { playerLevel: 9 })) {
        expect(c.kind === 'upgrade' && c.id === 'rifle').toBe(false);
      }
    }
  });

  it('taking it starts the rifle on its own level and leaves the pistol level on record (W1)', () => {
    const next = applyChoice(levelsWith({ pistol: 4 }), { kind: 'weapon', id: 'rifle', level: NEW_GUN_LEVEL });
    expect(next.rifle).toBe(1);
    expect(next.pistol).toBe(4);
    expect(activeWeapon(next)).toBe('rifle');
  });

  it('at the same level, the rifle is ahead of the pistol on every value', () => {
    for (let lv = 1; lv <= MAX_UPGRADE_LEVEL; lv++) {
      const before = levelsWith({ pistol: lv, damage: 3, attackSpeed: 2 });
      const after = applyChoice(before, { kind: 'weapon', id: 'rifle', level: lv });
      const a = computeStats(before);
      const b = computeStats(after);
      expect(b.damage).toBeGreaterThan(a.damage);
      expect(b.fireRate).toBeGreaterThan(a.fireRate);
      expect(b.range).toBeGreaterThan(a.range);
      expect(b.magazine).toBeGreaterThan(a.magazine);
    }
  });
});

describe('a run swapping to the rifle', () => {
  function openRun(): Run {
    return new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
  }
  /** Aimed the way the survivor faces at the start (−Z), so the gun has no turning to do before it fires (Z2). */
  const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true };

  it('fills the rifle magazine, cancels a reload and says so', () => {
    const run = openRun();
    run.player.ammo = 0;
    run.player.reloadLeft = 0.9;
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    expect(run.player.stats.weapon).toBe('rifle');
    expect(run.player.ammo).toBe(RIFLE.magazine);
    expect(run.player.reloadLeft).toBe(0);
    expect(run.drainEvents()).toContainEqual({ type: 'weaponChange', weapon: 'rifle' });
  });

  it('fires rifle rounds: faster, with the rifle speed and reach', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.drainEvents();
    const events: RunEvent[] = [];
    for (let i = 0, n = Math.round(2 / DT); i < n; i++) {
      run.step(DT, FIRE);
      events.push(...run.drainEvents());
    }
    const shots = events.filter((e) => e.type === 'shot').length;
    // 2 s at 2.6 shots/s: the first shot is free, so 6 shots (5.2 + 1).
    expect(shots).toBeGreaterThanOrEqual(6);
    expect(shots).toBeLessThanOrEqual(7);
    const b = run.bullets[run.bullets.length - 1];
    expect(b?.speed).toBe(RIFLE.bulletSpeed);
    expect(b?.range).toBe(RIFLE.range);
  });

  it('fires from the right shoulder: the flash and the round start to the right of the aim line', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.drainEvents();
    const { x, z } = run.player;
    run.step(DT, FIRE);
    const shot = run.drainEvents().find((e) => e.type === 'shot');
    // Aiming at −Z, the survivor's right is +X.
    expect(RIFLE.muzzleSide).toBeGreaterThan(0.1);
    expect(shot?.type === 'shot' ? shot.x : Number.NaN).toBeCloseTo(x + RIFLE.muzzleSide, 2);
    expect(shot?.type === 'shot' ? shot.z : Number.NaN).toBeCloseTo(z - RIFLE.muzzleForward, 2);
    expect(shot?.type === 'shot' ? shot.weapon : null).toBe('rifle');
    const b = run.bullets[0]!;
    expect(b.prevX).toBeCloseTo(x + RIFLE.muzzleSide, 2);
    expect(b.dirX).toBeCloseTo(0, 9);
    expect(b.dirZ).toBeCloseTo(-1, 9);
  });

  it('keeps the pistol on the centre line', () => {
    const run = openRun();
    const { x } = run.player;
    run.step(DT, FIRE);
    const shot = run.drainEvents().find((e) => e.type === 'shot');
    expect(PISTOL.muzzleSide).toBe(0);
    expect(shot?.type === 'shot' ? shot.weapon : null).toBe('pistol');
    expect(shot?.type === 'shot' ? shot.x : Number.NaN).toBeCloseTo(x, 6);
    expect(run.bullets[0]!.prevX).toBeCloseTo(x, 6);
  });

  it('a rifle round flies 12 m in the open, then disappears', () => {
    const run = openRun();
    const x = AT.x;
    run.bullets.push(round({ x, z: AT.z, prevX: x, prevZ: AT.z, dirX: 1, dirZ: 0, traveled: 0, damage: 14, speed: RIFLE.bulletSpeed, range: RIFLE.range, alive: true, pierce: 0, hits: [], knockback: 0.25, critChance: 0 }));
    const events: RunEvent[] = [];
    for (let i = 0; i < 120 && run.bullets.length > 0; i++) {
      updateBullets(run, DT);
      events.push(...run.drainEvents());
    }
    expect(run.bullets).toHaveLength(0);
    const end = events.find((e) => e.type === 'bulletExpired');
    expect(end?.type === 'bulletExpired' ? end.x - x : Number.NaN).toBeCloseTo(RIFLE.range, 6);
  });

  it('fires a whole 30-round magazine before it reloads', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.drainEvents();
    const events: RunEvent[] = [];
    const sec = (RIFLE.magazine - 1) / RIFLE.fireRate + 0.05;
    for (let i = 0, n = Math.round(sec / DT); i < n; i++) {
      run.step(DT, FIRE);
      events.push(...run.drainEvents());
    }
    expect(events.filter((e) => e.type === 'shot')).toHaveLength(RIFLE.magazine);
    expect(events.filter((e) => e.type === 'reloadStart')).toEqual([{ type: 'reloadStart', sec: RIFLE.reloadSec, weapon: 'rifle' }]);
  });

  it('offers the rifle card in a real level-up once the survivor is level 5', () => {
    let offered = false;
    for (let seed = 1; seed <= 40 && !offered; seed++) {
      const run = new Run({ seed, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
      run.player.xp.level = NEW_GUN_UNLOCK.minPlayerLevel - 1;
      run.debugGrantXp(xpToNext(NEW_GUN_UNLOCK.minPlayerLevel - 1));
      expect(run.player.xp.level).toBe(NEW_GUN_UNLOCK.minPlayerLevel);
      offered = run.choices.some((c) => c.kind === 'weapon' && c.id === 'rifle');
    }
    expect(offered).toBe(true);
  });

  it('never offers it in a level-up below level 5', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = new Run({ seed, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
      run.player.xp.level = NEW_GUN_UNLOCK.minPlayerLevel - 2;
      run.debugGrantXp(xpToNext(NEW_GUN_UNLOCK.minPlayerLevel - 2));
      expect(run.player.xp.level).toBe(NEW_GUN_UNLOCK.minPlayerLevel - 1);
      expect(run.choices.some((c) => c.kind === 'weapon')).toBe(false);
    }
  });
});
