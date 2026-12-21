import { describe, expect, it } from 'vitest';
import { applyAdditivePct, computeStats, initialLevels } from '../../src/sim/stats';

describe('applyAdditivePct (user rule: percentages add up, applied once to base)', () => {
  it('matches the user example: 100 base, +10% weapon, +15% passive → 125', () => {
    expect(applyAdditivePct(100, [0.1, 0.15])).toBeCloseTo(125);
  });
  it('is not compounding', () => {
    expect(applyAdditivePct(100, [0.1, 0.15])).not.toBeCloseTo(100 * 1.1 * 1.15);
  });
});

describe('computeStats', () => {
  it('starts with pistol level 1 and no passives', () => {
    const l = initialLevels();
    expect(l).toEqual({
      pistol: 1,
      rifle: 0,
      shotgun: 0,
      sniper: 0,
      minigun: 0,
      rocket: 0,
      flamethrower: 0,
      hp: 0,
      move: 0,
      attackSpeed: 0,
      damage: 0,
      piercing: 0,
      pickup: 0,
      xpGain: 0,
      regen: 0,
      range: 0,
      crit: 0,
      dodge: 0,
    });
    const s = computeStats(l);
    expect(s.damage).toBeCloseTo(10);
    expect(s.fireRate).toBeCloseTo(1.6);
    expect(s.fireInterval).toBeCloseTo(1 / 1.6);
    expect(s.moveSpeed).toBeCloseTo(5);
    expect(s.maxHp).toBe(100);
  });

  it('sums weapon and damage-passive bonuses on the base damage', () => {
    const s = computeStats({ ...initialLevels(), pistol: 2, damage: 1 });
    expect(s.damage).toBeCloseTo(10 * (1 + 0.15 + 0.1));
    expect(s.fireRate).toBeCloseTo(1.6 * (1 + 0.08));
  });

  it('adds weapon attack speed and attack-speed passive together', () => {
    const s = computeStats({ ...initialLevels(), pistol: 3, attackSpeed: 2 });
    expect(s.fireRate).toBeCloseTo(1.6 * (1 + 0.16 + 0.16));
  });

  it('adds flat max HP per hp level', () => {
    expect(computeStats({ ...initialLevels(), hp: 3 }).maxHp).toBe(100 + 20 + 20 + 25);
    expect(computeStats({ ...initialLevels(), hp: 10 }).maxHp).toBe(400);
  });

  it('reaches the spec totals at level 10', () => {
    const s = computeStats({ pistol: 10, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, hp: 10, move: 10, attackSpeed: 10, damage: 10, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 });
    expect(s.damageBonus).toBeCloseTo(2.2 + 1.0);
    expect(s.attackSpeedBonus).toBeCloseTo(1.04 + 0.8);
    expect(s.moveSpeed).toBeCloseTo(5 * 1.5);
  });
});
