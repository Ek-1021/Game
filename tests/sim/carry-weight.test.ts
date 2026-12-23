/**
 * The weight of the gun in the hands slows the soldier (beta 1.2, B6). Eren: "Aynı
 * mantığı movement speed için de uygulayacağız. Aynı kıyas movement speed için
 * de geçerli. Yani movement speed'i en az düşüren tabanca olsun, en çok düşüren
 * silah ise minigun olsun" and "Tabanca yavaşlatmayan olsun. Diğer silahlar
 * tabancaya referans alınarak hareket hızını düşürecek."
 */
import { describe, expect, it } from 'vitest';
import {
  CHEATS,
  DIFFICULTY,
  DIFFICULTY_MODES,
  ENEMIES,
  PASSIVES,
  PISTOL,
  PLAYER,
  RUN,
  WEAPON_IDS,
  WEAPONS,
  type WeaponId,
} from '../../src/config/balance';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { statBreakdown, statTrend } from '../../src/sim/stat-breakdown';
import { computeStats, initialLevels, NO_CHEAT } from '../../src/sim/stats';
import { chunksWith } from './prop-scene';

/** The levels with `gun` owned at level 1 (and the pistol, always owned). */
function owning(gun: WeaponId) {
  return { ...initialLevels(), [gun]: Math.max(1, initialLevels()[gun]) };
}

describe('the weight of the gun in the hands (B6)', () => {
  it('leaves the pistol without any slowdown and slows every other gun', () => {
    expect(PISTOL.carryMovePct).toBe(0);
    for (const id of WEAPON_IDS) {
      if (id === 'pistol') continue;
      expect(WEAPONS[id].carryMovePct, id).toBeLessThan(0);
    }
  });

  it('slows the soldier in the same order the guns turn: the faster a gun turns, the less it slows him', () => {
    const byTurn = [...WEAPON_IDS].sort((a, b) => WEAPONS[b].turnFactor - WEAPONS[a].turnFactor);
    for (let i = 1; i < byTurn.length; i++) {
      const lighter = WEAPONS[byTurn[i - 1]!];
      const heavier = WEAPONS[byTurn[i]!];
      expect(heavier.carryMovePct, `${byTurn[i - 1]} vs ${byTurn[i]}`).toBeLessThan(lighter.carryMovePct);
    }
  });

  it('is one more percentage in the move-speed sum, applied once with the Move card and a cheat', () => {
    for (const id of WEAPON_IDS) {
      const levels = { ...owning(id), move: 4 };
      const cheat = { ...NO_CHEAT, movePct: 0.25 };
      const s = computeStats(levels, undefined, id, cheat);
      expect(s.moveSpeed, id).toBeCloseTo(PLAYER.moveSpeed * (1 + PASSIVES.movePct * 4 + WEAPONS[id].carryMovePct + 0.25), 12);
    }
    // A cheat can still pull it down to its floor, never below.
    const floor = computeStats(owning('rifle'), undefined, 'rifle', { ...NO_CHEAT, movePct: -5 });
    expect(floor.moveSpeed).toBe(CHEATS.minMoveSpeed);
  });

  it('counts only the gun in the hands: the same levels move faster with the pistol out', () => {
    for (const id of WEAPON_IDS) {
      if (id === 'pistol') continue;
      const levels = owning(id);
      expect(computeStats(levels, undefined, id).moveSpeed, id).toBeLessThan(computeStats(levels, undefined, 'pistol').moveSpeed);
    }
  });

  it('shows on the stats screen as its own source, so the move speed reads as worse than the base', () => {
    const pistol = statBreakdown(initialLevels(), undefined, 'pistol').moveSpeed;
    expect(pistol.sources.map((s) => s.id)).not.toContain('weight');
    expect(statTrend('moveSpeed', pistol)).toBe('same');
    for (const id of WEAPON_IDS) {
      if (id === 'pistol') continue;
      const line = statBreakdown(owning(id), undefined, id).moveSpeed;
      expect(line.sources, id).toEqual([{ id: 'weight', level: 0, amount: WEAPONS[id].carryMovePct }]);
      expect(line.value, id).toBeCloseTo(PLAYER.moveSpeed * (1 + WEAPONS[id].carryMovePct), 12);
      expect(statTrend('moveSpeed', line), id).toBe('worse');
    }
  });

  it('keeps every zombie but the Runner slower than the soldier with any gun in his hands, even at Nightmare at the curve’s top', () => {
    const top = DIFFICULTY[DIFFICULTY.length - 1]!;
    const slowestSoldier = Math.min(...WEAPON_IDS.map((id) => PLAYER.moveSpeed * (1 + WEAPONS[id].carryMovePct)));
    for (const [kind, def] of Object.entries(ENEMIES)) {
      if (kind === 'runner') continue;
      const fastest = def.speed * (1 + def.speedJitter) * (def.speedScales ? top.speedMul * DIFFICULTY_MODES.nightmare.speed : 1);
      expect(fastest, kind).toBeLessThan(slowestSoldier);
    }
  });

  it('slows the survivor in play: he covers less ground in a second with the M4A1 than with the pistol', () => {
    const covered = (gun: WeaponId): number => {
      const run = new Run({ seed: 3, aimMode: 'auto', spawning: false, crates: false, chunks: chunksWith([]) });
      if (gun !== 'pistol') {
        run.cheatGun(gun);
        if (run.player.weapon !== gun) run.switchWeapon(gun);
      }
      expect(run.player.weapon).toBe(gun);
      const input: InputState = { move: { x: 1, z: 0 }, aim: null, fire: false };
      const x0 = run.player.x;
      const steps = Math.round(1 / RUN.fixedDt);
      for (let i = 0; i < steps; i++) run.step(RUN.fixedDt, input);
      return run.player.x - x0;
    };
    const pistol = covered('pistol');
    const rifle = covered('rifle');
    expect(pistol).toBeCloseTo(PLAYER.moveSpeed, 1);
    expect(rifle / pistol).toBeCloseTo(1 + WEAPONS.rifle.carryMovePct, 2);
  });
});
