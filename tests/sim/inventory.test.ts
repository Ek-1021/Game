/**
 * Two guns carried at once (U8). Taking the rifle puts it in the hands and
 * keeps the pistol, its level and its rounds, on the belt. The survivor can
 * switch between them at any time: each gun keeps the rounds left in its
 * magazine, and a reload cut short by a switch starts again from the
 * beginning when that gun comes back (Eren: "Reload süresinde ise sıfırdan
 * başlayacak"). Every gun owned is upgraded on cards, in the hands or put away (Y1).
 */
import { describe, expect, it } from 'vitest';
import { PISTOL, RIFLE, RUN } from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import type { InputState } from '../../src/sim/input';
import { xpToNext } from '../../src/sim/leveling';
import { Run } from '../../src/sim/run';
import { computeStats, initialLevels, NO_SUPPLY, type UpgradeLevels } from '../../src/sim/stats';
import { rollChoices } from '../../src/sim/upgrades';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
/** Aimed the way the survivor faces at the start, so the gun has no turning to do before it fires (Z2). */
const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true };
const HOLD: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: false };

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
}

/** A run with the rifle taken at pistol level 3, the pistol left with `pistolRounds`. */
function armedRun(pistolRounds = 9): Run {
  const run = openRun();
  run.player.levels = { ...run.player.levels, pistol: 3 };
  run.refreshStats();
  run.player.ammo = pistolRounds;
  run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 3 });
  run.drainEvents();
  return run;
}

function stepFor(run: Run, sec: number, input: InputState): void {
  const n = Math.round(sec / DT);
  for (let i = 0; i < n; i++) run.step(DT, input);
}

describe('carrying two guns', () => {
  it('starts with the pistol in the hands and no rifle to switch to', () => {
    const run = openRun();
    expect(run.player.weapon).toBe('pistol');
    expect(run.switchWeapon('rifle')).toBe(false);
    expect(run.player.weapon).toBe('pistol');
    expect(run.player.stats.weapon).toBe('pistol');
    expect(run.drainEvents().filter((e) => e.type === 'weaponChange')).toEqual([]);
  });

  it('taking the rifle puts it in the hands and keeps the pistol with its level and rounds', () => {
    const run = armedRun(9);
    const p = run.player;
    expect(p.weapon).toBe('rifle');
    expect(p.stats.weapon).toBe('rifle');
    expect(p.ammo).toBe(RIFLE.magazine);
    expect(p.rounds.pistol).toBe(9);
    expect(p.levels.pistol).toBe(3);
    expect(p.levels.rifle).toBe(3);
  });

  it('switching keeps each gun\'s rounds: the rifle left at 15 comes back at 15', () => {
    const run = armedRun(9);
    const p = run.player;
    p.ammo = 15;
    expect(run.switchWeapon('pistol')).toBe(true);
    expect(p.weapon).toBe('pistol');
    expect(p.ammo).toBe(9);
    expect(p.stats.weapon).toBe('pistol');
    expect(p.stats.magazine).toBe(PISTOL.magazine);
    expect(run.drainEvents()).toContainEqual({ type: 'weaponChange', weapon: 'pistol' });
    p.ammo = 4;
    expect(run.switchWeapon('rifle')).toBe(true);
    expect(p.ammo).toBe(15);
    expect(p.rounds.pistol).toBe(4);
    expect(p.stats.weapon).toBe('rifle');
  });

  it('switching to the gun already in the hands does nothing', () => {
    const run = armedRun();
    expect(run.switchWeapon('rifle')).toBe(false);
    expect(run.drainEvents()).toEqual([]);
  });

  it('a reload cut short by a switch starts again from the beginning when the gun comes back', () => {
    const run = armedRun(9);
    const p = run.player;
    p.ammo = 1;
    stepFor(run, 0.1, FIRE); // the last rifle round: the reload starts
    expect(p.ammo).toBe(0);
    expect(p.reloadLeft).toBeGreaterThan(0);
    stepFor(run, RIFLE.reloadSec * 0.75, HOLD); // most of the way through it
    expect(p.reloadLeft).toBeGreaterThan(0);
    run.switchWeapon('pistol');
    expect(p.reloadLeft).toBe(0);
    // The pistol fires at once.
    const before = run.tally.shotsFired;
    stepFor(run, 0.1, FIRE);
    expect(run.tally.shotsFired).toBeGreaterThan(before);
    run.switchWeapon('rifle');
    expect(p.ammo).toBe(0);
    expect(p.reloadLeft).toBeCloseTo(RIFLE.reloadSec, 9);
    stepFor(run, RIFLE.reloadSec - 0.1, HOLD);
    expect(p.ammo).toBe(0);
    stepFor(run, 0.2, HOLD);
    expect(p.ammo).toBe(RIFLE.magazine);
  });

  it('the values follow the gun in the hands, passives and boosts included', () => {
    const run = armedRun();
    const p = run.player;
    p.levels = { ...p.levels, damage: 2, attackSpeed: 1 };
    run.boosts.damage = 5;
    run.refreshStats();
    expect(p.stats).toEqual(computeStats(p.levels, run.supplyBonus(), 'rifle'));
    run.switchWeapon('pistol');
    expect(p.stats).toEqual(computeStats(p.levels, run.supplyBonus(), 'pistol'));
    // A card or a boost does not put the other gun in the hands.
    run.applyUpgrade({ kind: 'upgrade', id: 'rifle', from: 3, to: 4 });
    expect(p.weapon).toBe('pistol');
    run.boosts.damage = 0;
    run.refreshStats();
    expect(p.stats.weapon).toBe('pistol');
  });

  it('computeStats takes the gun in the hands; by default the best one owned', () => {
    const levels: UpgradeLevels = { ...initialLevels(), pistol: 4, rifle: 4 };
    expect(computeStats(levels).weapon).toBe('rifle');
    expect(computeStats(levels, NO_SUPPLY, 'pistol').weapon).toBe('pistol');
    expect(computeStats(levels, NO_SUPPLY, 'pistol').damage).toBeCloseTo(
      computeStats({ ...levels, rifle: 0 }).damage,
      9,
    );
  });
});

describe('upgrade cards with two guns (Y1: every gun owned is upgraded, in the hands or put away)', () => {
  const both: UpgradeLevels = { ...initialLevels(), pistol: 3, rifle: 3 };

  it('deal both guns\' upgrades, whichever is in the hands', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 400; seed++) {
      for (const c of rollChoices(both, new Rng(seed), { playerLevel: 9 })) {
        // Both slots are full: a gun dealt is another heavy gun, for the rifle's slot (Z3).
        if (c.kind === 'weapon') {
          expect(c.id).not.toBe('rifle');
          expect(c).toMatchObject({ replaces: 'rifle' });
        }
        if (c.kind === 'upgrade' && (c.id === 'pistol' || c.id === 'rifle')) seen.add(c.id);
      }
    }
    expect([...seen].sort()).toEqual(['pistol', 'rifle']);
  });

  it('deal the pistol\'s upgrade at a real level-up with the rifle in the hands (Eren\'s case)', () => {
    let pistolCards = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const run = armedRun();
      (run as unknown as { cardRng: Rng }).cardRng = new Rng(seed);
      expect(run.player.weapon).toBe('rifle');
      run.debugGrantXp(xpToNext(run.player.xp.level));
      expect(run.state).toBe('levelup');
      if (run.choices.some((c) => c.kind === 'upgrade' && c.id === 'pistol')) pistolCards++;
    }
    expect(pistolCards).toBeGreaterThan(0);
  });

  it('raise the gun put away without changing the gun in the hands; it comes out at its new level', () => {
    const run = armedRun();
    const p = run.player;
    const rifleDamage = p.stats.damage;
    const from = p.levels.pistol;
    run.applyUpgrade({ kind: 'upgrade', id: 'pistol', from, to: from + 1 });
    expect(p.levels.pistol).toBe(from + 1);
    expect(p.weapon).toBe('rifle');
    expect(p.stats.damage).toBe(rifleDamage);
    run.switchWeapon('pistol');
    expect(p.stats.damage).toBeCloseTo(computeStats(p.levels, NO_SUPPLY, 'pistol').damage, 9);
  });

  it('never deal a gun not owned: only its own card brings it', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const c of rollChoices(initialLevels(), new Rng(seed), { playerLevel: 1 })) {
        expect(c.kind === 'upgrade' && c.id === 'rifle').toBe(false);
      }
    }
  });
});

