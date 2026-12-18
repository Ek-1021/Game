import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { initialLevels } from '../../src/sim/stats';
import { applyChoice, availableUpgrades, rollChoices } from '../../src/sim/upgrades';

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
    const levels = { pistol: 10, rifle: 0, damage: 10, attackSpeed: 10, hp: 3, move: 2 };
    const c = rollChoices(levels, new Rng(9));
    expect(c).toHaveLength(3);
    expect(c.filter((x) => x.kind === 'heal')).toHaveLength(1);
  });

  it('offers only first aid when everything is maxed', () => {
    const levels = { pistol: 10, rifle: 0, damage: 10, attackSpeed: 10, hp: 10, move: 10 };
    expect(availableUpgrades(levels)).toEqual([]);
    expect(rollChoices(levels, new Rng(2))).toEqual([{ kind: 'heal' }]);
  });

  it('respects the weights (pistol ≈ 30% of first cards)', () => {
    const rng = new Rng(77);
    let pistol = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const first = rollChoices(initialLevels(), rng)[0];
      if (first?.kind === 'upgrade' && first.id === 'pistol') pistol++;
    }
    expect(Math.abs(pistol / n - 0.3)).toBeLessThan(0.02);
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
