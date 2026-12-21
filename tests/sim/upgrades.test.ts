import { describe, expect, it } from 'vitest';
import { CARD_RARITY, NEW_WEAPON_RARITY, RARITIES, RARITY_WEIGHT, UPGRADE_IDS } from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import { initialLevels } from '../../src/sim/stats';
import { applyChoice, availableUpgrades, cardRarity, cardWeight, rollChoices } from '../../src/sim/upgrades';

describe('rollChoices', () => {
  it('offers three distinct upgrades from a fresh run', () => {
    const c = rollChoices(initialLevels(), new Rng(1));
    expect(c).toHaveLength(3);
    const ids = c.map((x) => (x.kind === 'upgrade' ? x.id : 'heal'));
    expect(new Set(ids).size).toBe(3);
    expect(ids).not.toContain('heal');
  });

  it('describes the level transition', () => {
    const levels = { ...initialLevels(), damage: 4 };
    for (let seed = 0; seed < 50; seed++) {
      for (const c of rollChoices(levels, new Rng(seed))) {
        if (c.kind === 'upgrade' && c.id === 'damage') expect([c.from, c.to]).toEqual([4, 5]);
        if (c.kind === 'upgrade' && c.id === 'pistol') expect([c.from, c.to]).toEqual([1, 2]);
        if (c.kind === 'upgrade' && c.id === 'hp') expect([c.from, c.to]).toEqual([0, 1]);
      }
    }
  });

  it('never offers a maxed upgrade', () => {
    const levels = { ...initialLevels(), pistol: 10, damage: 10 };
    for (let seed = 0; seed < 200; seed++) {
      for (const c of rollChoices(levels, new Rng(seed))) {
        expect(c.kind === 'upgrade' && (c.id === 'pistol' || c.id === 'damage')).toBe(false);
      }
    }
  });

  it('fills missing slots with a single first-aid card', () => {
    const levels = { pistol: 10, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 10, attackSpeed: 10, hp: 3, move: 2, piercing: 0, pickup: 10, xpGain: 10, regen: 10, range: 10, crit: 10, dodge: 10 };
    const c = rollChoices(levels, new Rng(9));
    expect(c).toHaveLength(3);
    expect(c.filter((x) => x.kind === 'heal')).toHaveLength(1);
  });

  it('offers only first aid when everything is maxed', () => {
    const levels = { pistol: 10, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 10, attackSpeed: 10, hp: 10, move: 10, piercing: 0, pickup: 10, xpGain: 10, regen: 10, range: 10, crit: 10, dodge: 10 };
    expect(availableUpgrades(levels)).toEqual([]);
    expect(rollChoices(levels, new Rng(2))).toEqual([{ kind: 'heal' }]);
  });

  it('respects the weights (the pistol takes its weight\'s share of first cards)', () => {
    // A card's chance is its rarity's weight over the weights of every card that can come.
    const pool = availableUpgrades(initialLevels());
    const total = pool.reduce((sum, id) => sum + RARITY_WEIGHT[CARD_RARITY[id]], 0);
    const share = RARITY_WEIGHT[CARD_RARITY.pistol] / total;
    const rng = new Rng(77);
    let pistol = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const first = rollChoices(initialLevels(), rng)[0];
      if (first?.kind === 'upgrade' && first.id === 'pistol') pistol++;
    }
    expect(Math.abs(pistol / n - share)).toBeLessThan(0.01);
  });
});

describe('rarity', () => {
  it('orders six tiers from common to legendary, each rarer than the last', () => {
    expect(RARITIES).toEqual(['common', 'uncommon', 'rare', 'veryRare', 'epic', 'legendary']);
    for (let i = 1; i < RARITIES.length; i++) {
      expect(RARITY_WEIGHT[RARITIES[i]!]).toBeLessThan(RARITY_WEIGHT[RARITIES[i - 1]!]);
    }
  });

  it('classes every card: the new rifle legendary, the pistol and first aid common', () => {
    expect(cardRarity({ kind: 'weapon', id: 'rifle', level: 3 })).toBe('legendary');
    expect(NEW_WEAPON_RARITY.rifle).toBe('legendary');
    expect(cardRarity({ kind: 'upgrade', id: 'pistol', from: 1, to: 2 })).toBe('common');
    expect(cardRarity({ kind: 'heal' })).toBe('common');
    for (const id of UPGRADE_IDS) {
      expect(cardRarity({ kind: 'upgrade', id, from: 1, to: 2 })).toBe(CARD_RARITY[id]);
    }
  });

  it('takes every card weight from its rarity alone', () => {
    for (const id of UPGRADE_IDS) {
      const c = { kind: 'upgrade', id, from: 1, to: 2 } as const;
      expect(cardWeight(c)).toBe(RARITY_WEIGHT[CARD_RARITY[id]]);
    }
    expect(cardWeight({ kind: 'weapon', id: 'rifle', level: 2 })).toBe(RARITY_WEIGHT.legendary);
  });

  it('deals the new rifle far less often than a pistol upgrade (about the ratio of their weights)', () => {
    const rng = new Rng(5);
    const levels = { ...initialLevels(), pistol: 3 };
    let rifle = 0;
    let pistol = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const first = rollChoices(levels, rng, { playerLevel: 10 })[0];
      if (first?.kind === 'weapon' && first.id === 'rifle') rifle++;
      if (first?.kind === 'upgrade' && first.id === 'pistol') pistol++;
    }
    const expected = RARITY_WEIGHT.legendary / RARITY_WEIGHT[CARD_RARITY.pistol];
    expect(rifle).toBeGreaterThan(0);
    expect(Math.abs(rifle / pistol - expected)).toBeLessThan(0.03);
  });
});

describe('applyChoice', () => {
  it('raises the chosen level and returns a new object', () => {
    const l = initialLevels();
    const next = applyChoice(l, { kind: 'upgrade', id: 'move', from: 0, to: 1 });
    expect(next.move).toBe(1);
    expect(l.move).toBe(0);
  });
  it('leaves levels unchanged for first aid', () => {
    const l = initialLevels();
    expect(applyChoice(l, { kind: 'heal' })).toEqual(l);
  });
});
