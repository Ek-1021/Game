/**
 * The two-slot inventory (beta 1.0, Z3) and the military drum (Z4).
 *
 * At most one light gun (the pistol, and those to come) and one heavy gun (the
 * rifle or the shotgun). A new gun's card still comes for a full slot, less
 * often; taken, it throws away the gun in that slot. Eren (Q2): the gun thrown
 * away loses its own level (taken again it starts at level 1); its attachments
 * and the upgrades acting on it rest and work again once it is back; the soldier's
 * general upgrades are untouched.
 *
 * The military drum: the M4A1's legendary attachment, 100 rounds, reload time
 * unchanged.
 */
import { describe, expect, it } from 'vitest';
import {
  ATTACHMENTS,
  INVENTORY,
  MILITARY_DRUM,
  NEW_GUN_UNLOCK,
  RARITY_WEIGHT,
  RIFLE,
  RUN,
  SHOTGUN,
} from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import { Run } from '../../src/sim/run';
import { computeStats, gunInSlot, initialLevels, noAttachments, type UpgradeLevels } from '../../src/sim/stats';
import {
  applyChoice,
  availableAttachments,
  availableNewGuns,
  availableUpgrades,
  cardWeight,
  rollChoices,
} from '../../src/sim/upgrades';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
}

describe('two slots: the cards', () => {
  it('offers every heavy gun while the heavy slot is empty, none before NEW_GUN_UNLOCK', () => {
    expect(availableNewGuns(initialLevels(), NEW_GUN_UNLOCK.minPlayerLevel - 1)).toEqual([]);
    expect(availableNewGuns(initialLevels(), NEW_GUN_UNLOCK.minPlayerLevel)).toEqual([
      { id: 'rifle' },
      { id: 'shotgun' },
      { id: 'sniper' },
      { id: 'minigun' },
      { id: 'rocket' },
      { id: 'flamethrower' },
    ]);
  });

  it('with the heavy slot full, offers the other heavy guns to replace it, at half the weight', () => {
    const rifle = levelsWith({ rifle: 3 });
    expect(availableNewGuns(rifle, 9)).toEqual([
      { id: 'shotgun', replaces: 'rifle' },
      { id: 'sniper', replaces: 'rifle' },
      { id: 'minigun', replaces: 'rifle' },
      { id: 'rocket', replaces: 'rifle' },
      { id: 'flamethrower', replaces: 'rifle' },
    ]);
    expect(INVENTORY.fullSlotWeight).toBe(0.5);
    expect(cardWeight({ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' })).toBe(
      RARITY_WEIGHT.veryRare * INVENTORY.fullSlotWeight,
    );
    expect(cardWeight({ kind: 'weapon', id: 'shotgun', level: 1 })).toBe(RARITY_WEIGHT.veryRare);
  });

  it('keeps dealing guns for a full slot, never giving one already owned', () => {
    const rifle = levelsWith({ rifle: 3 });
    const dealt = new Set<string>();
    for (let seed = 0; seed < 600; seed++) {
      for (const c of rollChoices(rifle, new Rng(seed), { playerLevel: 9 })) {
        if (c.kind !== 'weapon') continue;
        expect(c.id).not.toBe('rifle');
        expect(c).toMatchObject({ kind: 'weapon', level: 1, replaces: 'rifle' });
        dealt.add(c.id);
      }
    }
    expect([...dealt].sort()).toEqual(['flamethrower', 'minigun', 'rocket', 'shotgun', 'sniper']);
  });
});

describe('two slots: taking a gun for a full slot', () => {
  it('throws the old gun away with its level; the other slot and the general upgrades stay', () => {
    const before = levelsWith({ pistol: 4, rifle: 6, damage: 2, piercing: 3 });
    const after = applyChoice(before, { kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' });
    expect(after.rifle).toBe(0);
    expect(after.shotgun).toBe(1);
    expect(after.pistol).toBe(4);
    expect(after.damage).toBe(2);
    // Piercing stays on record (Q2), and the shotgun's pellets pierce too (A1), so it is still dealt.
    expect(after.piercing).toBe(3);
    expect(availableUpgrades(after)).toContain('piercing');
    // With only the pistol left it rests: no gun it works for is owned.
    const pistolOnly = levelsWith({ pistol: 4, piercing: 3 });
    expect(availableUpgrades(pistolOnly)).not.toContain('piercing');
    expect(gunInSlot(after, 'heavy')).toBe('shotgun');
  });

  it('in a run, puts the new gun loaded into the hands', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' });
    const p = run.player;
    expect(p.weapon).toBe('shotgun');
    expect(p.ammo).toBe(SHOTGUN.magazine);
    expect(p.levels.rifle).toBe(0);
    expect(run.switchWeapon('rifle')).toBe(false);
    expect(run.switchWeapon('pistol')).toBe(true);
  });

  it('taken again later, the old gun starts at level 1 and its Piercing works again', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    for (let l = 1; l < 5; l++) run.applyUpgrade({ kind: 'upgrade', id: 'rifle', from: l, to: l + 1 });
    run.applyUpgrade({ kind: 'upgrade', id: 'piercing', from: 0, to: 1 });
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' });
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1, replaces: 'shotgun' });
    expect(run.player.levels.rifle).toBe(1);
    expect(run.player.stats.pierce).toBe(1);
  });

  it('the Guns cheat replaces the gun in the slot the same way', () => {
    const run = openRun();
    expect(run.cheatGun('rifle')).toBe(true);
    expect(run.cheatGun('shotgun')).toBe(true);
    expect(run.player.levels.rifle).toBe(0);
    expect(run.player.weapon).toBe('shotgun');
    expect(run.cheatGun('shotgun')).toBe(false);
    expect(run.cheatGun('pistol')).toBe(false);
  });

  it('the level cheat takes a replacing card back and gives the old gun back with its level', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.applyUpgrade({ kind: 'upgrade', id: 'rifle', from: 1, to: 2 });
    run.player.xp.level = 9;
    run.debugGrantXp(5000);
    let picked = false;
    for (let guard = 0; guard < 400 && !picked && run.state === 'levelup'; guard++) {
      const i = run.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'shotgun');
      if (i >= 0) {
        run.choose(i);
        picked = true;
      } else if (run.rerollsLeft > 0) run.reroll();
      else run.choose(0);
    }
    expect(picked).toBe(true);
    run.pendingLevels = 0;
    run.state = 'playing';
    run.choices = [];
    while (run.player.levels.shotgun > 0) expect(run.cheatLevel(-1)).toBe(true);
    expect(run.player.levels.rifle).toBe(2);
    expect(run.player.weapon).toBe('rifle');
  });
});

describe('the military drum (Z4)', () => {
  it('is the rifle’s legendary attachment, dealt from level 5 with the rifle owned', () => {
    expect(ATTACHMENTS.militaryDrum).toEqual({ gun: 'rifle', rarity: 'legendary', minPlayerLevel: 5 });
    expect(availableAttachments(initialLevels(), 9, noAttachments())).not.toContain('militaryDrum');
    expect(availableAttachments(levelsWith({ rifle: 1 }), 9, noAttachments())).toContain('militaryDrum');
    expect(availableAttachments(levelsWith({ rifle: 1 }), 4, noAttachments())).not.toContain('militaryDrum');
    expect(availableAttachments(levelsWith({ rifle: 1 }), 9, { ...noAttachments(), militaryDrum: true })).not.toContain(
      'militaryDrum',
    );
  });

  it('holds 100 rounds and leaves the reload time alone; the other guns are untouched', () => {
    expect(MILITARY_DRUM.magazine).toBe(100);
    const drum = { ...noAttachments(), militaryDrum: true };
    const levels = levelsWith({ rifle: 1 });
    const s = computeStats(levels, undefined, 'rifle', undefined, false, drum);
    expect(s.magazine).toBe(100);
    expect(s.reloadSec).toBe(RIFLE.reloadSec);
    expect(computeStats(levels, undefined, 'pistol', undefined, false, drum).magazine).toBe(17);
  });

  it('goes on full, and the rifle fires all 100 before it reloads', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.player.ammo = 5;
    run.applyUpgrade({ kind: 'attachment', id: 'militaryDrum' });
    expect(run.player.ammo).toBe(100);
    expect(run.player.stats.magazine).toBe(100);
    const fire = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true };
    let shots = 0;
    let reloads = 0;
    for (let i = 0, n = Math.round((99 / RIFLE.fireRate + 0.05) / DT); i < n; i++) {
      run.step(DT, fire);
      for (const e of run.drainEvents()) {
        if (e.type === 'shot') shots++;
        if (e.type === 'reloadStart') reloads++;
      }
    }
    expect(shots).toBe(100);
    expect(reloads).toBe(1);
  });

  it('rests while the rifle is thrown away and holds 100 again when the rifle comes back', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.applyUpgrade({ kind: 'attachment', id: 'militaryDrum' });
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' });
    expect(run.player.attachments.militaryDrum).toBe(true);
    expect(run.player.stats.magazine).toBe(SHOTGUN.magazine);
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1, replaces: 'shotgun' });
    expect(run.player.stats.magazine).toBe(100);
    expect(run.player.ammo).toBe(100);
  });
});
