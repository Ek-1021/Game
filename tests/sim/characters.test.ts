/** The characters: who is played decides the starting gun and which guns' cards are dealt. */
import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, CHARACTERS, DEFAULT_CHARACTER, NEW_WEAPON_RARITY, PLAYER, WEAPON_IDS } from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import { Run } from '../../src/sim/run';
import { initialLevels } from '../../src/sim/stats';
import { availableNewGuns, rollChoices } from '../../src/sim/upgrades';

describe('characters', () => {
  it('each starts with a gun of their own set, which has no card of its own', () => {
    for (const id of CHARACTER_IDS) {
      expect(CHARACTERS[id].weapons, id).toContain(CHARACTERS[id].startingGun);
      expect(NEW_WEAPON_RARITY[CHARACTERS[id].startingGun], id).toBeNull();
      const run = new Run({ seed: 1, aimMode: 'auto', character: id });
      expect(run.player.weapon, id).toBe(CHARACTERS[id].startingGun);
    }
  });

  it('the soldier is the survivor the game always had: the pistol, every gun, the base values', () => {
    const run = new Run({ seed: 1, aimMode: 'auto' });
    expect(run.character).toBe(DEFAULT_CHARACTER);
    expect(run.character).toBe('soldier');
    expect(CHARACTERS.soldier.weapons).toEqual(WEAPON_IDS);
    expect(run.player.weapon).toBe('pistol');
    expect(run.player.stats.moveSpeed).toBe(PLAYER.moveSpeed);
    expect(run.player.maxHp).toBe(PLAYER.maxHp);
  });

  it('a gun outside the weapon set is never dealt', () => {
    const weapons = ['pistol', 'rifle'] as const;
    expect(availableNewGuns(initialLevels(), 10, weapons).map((g) => g.id)).toEqual(['rifle']);
    const rng = new Rng(3);
    const dealt = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      for (const c of rollChoices(initialLevels(), rng, { playerLevel: 10, weapons })) if (c.kind === 'weapon') dealt.add(c.id);
    }
    expect([...dealt]).toEqual(['rifle']);
  });
});
