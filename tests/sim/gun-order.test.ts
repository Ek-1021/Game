/**
 * Eren's orders of the guns (beta 1.2), which must hold at every level 1–10
 * between guns at the same level: "Bu verdiğim kıyası bir levelden 10 levele
 * kadar aradaki bütün levellerle birlikte her levelde bu kıyası karşılamasını
 * istiyorum." The passive cards, the supply boosts and the cheats give every
 * gun the same share, so they never change an order.
 */
import { describe, expect, it } from 'vitest';
import { MAX_UPGRADE_LEVEL, MILITARY_DRUM, type WeaponId } from '../../src/config/balance';
import { computeStats, initialLevels, type PlayerStats } from '../../src/sim/stats';

/** The values of `gun` at `level`, owned alone with nothing else taken. */
function at(gun: WeaponId, level: number): PlayerStats {
  const levels = { ...initialLevels(), [gun]: level };
  return computeStats(levels, undefined, gun);
}

const LEVELS = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => i + 1);

/** True when `value` strictly falls along `order` (first the largest) at every level. */
function expectFalling(order: WeaponId[], value: (s: PlayerStats, gun: WeaponId) => number): void {
  for (const level of LEVELS) {
    const values = order.map((g) => value(at(g, level), g));
    for (let i = 1; i < order.length; i++) {
      expect(values[i - 1]!, `level ${level}: ${order[i - 1]} over ${order[i]}`).toBeGreaterThan(values[i]!);
    }
  }
}

describe('Eren’s orders of the guns, at every level 1–10', () => {
  it('fire rate: minigun, M4A1, flamethrower, Glock 17, shotgun, sniper, rocket launcher', () => {
    expectFalling(['minigun', 'rifle', 'flamethrower', 'pistol', 'shotgun', 'sniper', 'rocket'], (s) => s.fireRate);
  });

  it('range: sniper, rocket launcher, M4A1, minigun, Glock 17, shotgun, flamethrower', () => {
    expectFalling(['sniper', 'rocket', 'rifle', 'minigun', 'pistol', 'shotgun', 'flamethrower'], (s) => s.range);
  });

  it('magazine (shots a fill holds): minigun, flamethrower, M4A1 even with its drum, Glock 17, shotgun, sniper, rocket launcher', () => {
    // The M4A1 counted with the military drum's 100 rounds (Eren: "m4a1 (+military drum)").
    expectFalling(['minigun', 'flamethrower', 'rifle', 'pistol', 'shotgun', 'sniper', 'rocket'], (s, g) =>
      g === 'rifle' ? MILITARY_DRUM.magazine : s.magazine,
    );
  });

  it('turn speed: Glock 17, shotgun, M4A1, sniper, rocket launcher, flamethrower, minigun', () => {
    expectFalling(['pistol', 'shotgun', 'rifle', 'sniper', 'rocket', 'flamethrower', 'minigun'], (s) => s.turnRate);
  });

  it('move speed with the gun in the hands, in the same order: the minigun slows the soldier the most (B6)', () => {
    expectFalling(['pistol', 'shotgun', 'rifle', 'sniper', 'rocket', 'flamethrower', 'minigun'], (s) => s.moveSpeed);
  });

  it('one round’s damage: the sniper’s the highest; the rocket’s a little under it', () => {
    const others: WeaponId[] = ['pistol', 'rifle', 'shotgun', 'minigun', 'flamethrower', 'rocket'];
    for (const level of LEVELS) {
      const sniper = at('sniper', level).damage;
      for (const g of others) expect(at(g, level).damage, `level ${level}: ${g}`).toBeLessThan(sniper);
      const rocket = at('rocket', level).damage;
      expect(rocket / sniper, `level ${level}`).toBeGreaterThanOrEqual(0.8);
      // Second only to the sniper among single rounds.
      for (const g of ['pistol', 'rifle', 'shotgun', 'minigun', 'flamethrower'] as WeaponId[]) {
        expect(at(g, level).damage, `level ${level}: ${g} under the rocket`).toBeLessThan(rocket);
      }
    }
  });
});
