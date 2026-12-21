import { describe, expect, it } from 'vitest';
import { CRATE, MAX_UPGRADE_LEVEL, PASSIVES, PISTOL, PLAYER, RIFLE, UPGRADE_IDS } from '../../src/config/balance';
import { shownStatKeys, STAT_KEYS, statBreakdown, upgradeSummary } from '../../src/sim/stat-breakdown';
import { computeStats, hpBonus, initialLevels, pistolBonus, weaponBonus, type UpgradeLevels } from '../../src/sim/stats';

/** A run four picks in: Glock 4, two damage passives, one of each other. */
const SAMPLE: UpgradeLevels = { pistol: 4, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 2, attackSpeed: 1, hp: 3, move: 2, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 };

const SHAPES: UpgradeLevels[] = [
  initialLevels(),
  SAMPLE,
  { pistol: 10, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 10, attackSpeed: 10, hp: 10, move: 10, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 },
  { pistol: 1, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 0, attackSpeed: 5, hp: 0, move: 7, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 },
  { pistol: 4, rifle: 6, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 2, attackSpeed: 1, hp: 3, move: 2, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 },
];

/** The same run after taking the M4A1 Carbine at Glock level 4. */
const RIFLED: UpgradeLevels = { ...SAMPLE, rifle: 4 };
/** Upgrades the screen lists for SAMPLE: the ones taken (not the rifle, Piercing or the passives of 0.9v). */
const PISTOL_ROWS = UPGRADE_IDS.filter((id) => SAMPLE[id] > 0);

describe('statBreakdown', () => {
  it('lists every value the stats screen shows, in its order', () => {
    // Beta 1.1 (A6): the gun's values first, then the survivor's.
    expect(STAT_KEYS).toEqual([
      'damage',
      'critChance',
      'pellets',
      'fireRate',
      'turnSpeed',
      'range',
      'magazine',
      'reloadTime',
      'shellTime',
      'pierce',
      'maxHp',
      'regen',
      'dodge',
      'moveSpeed',
      'pickupRadius',
      'xpGain',
    ]);
    expect(Object.keys(statBreakdown(SAMPLE)).sort()).toEqual([...STAT_KEYS].sort());
  });

  it('starts every value from its base in balance.ts', () => {
    const b = statBreakdown(SAMPLE);
    expect(b.damage.base).toBe(PISTOL.damage);
    expect(b.fireRate.base).toBe(PISTOL.fireRate);
    expect(b.moveSpeed.base).toBe(PLAYER.moveSpeed);
    expect(b.maxHp.base).toBe(PLAYER.maxHp);
    expect(b.range.base).toBe(PISTOL.range);
    expect(b.magazine.base).toBe(PISTOL.magazine);
    expect(b.reloadTime.base).toBe(PISTOL.reloadSec);
    expect(b.pickupRadius.base).toBe(PLAYER.pickupRadius);
  });

  it.each(SHAPES)('ends every value where the game computes it (%o)', (levels) => {
    const b = statBreakdown(levels);
    const s = computeStats(levels);
    expect(b.damage.value).toBe(s.damage);
    expect(b.fireRate.value).toBe(s.fireRate);
    expect(b.moveSpeed.value).toBe(s.moveSpeed);
    expect(b.maxHp.value).toBe(s.maxHp);
    expect(b.range.value).toBe(s.range);
    expect(b.magazine.value).toBe(s.magazine);
    expect(b.reloadTime.value).toBe(s.reloadSec);
    expect(b.pickupRadius.value).toBe(PLAYER.pickupRadius);
  });

  it.each(SHAPES)('adds the boosts up to the totals the game applies (%o)', (levels) => {
    const b = statBreakdown(levels);
    const s = computeStats(levels);
    expect(b.damage.total).toBeCloseTo(s.damageBonus, 12);
    expect(b.fireRate.total).toBeCloseTo(s.attackSpeedBonus, 12);
    for (const key of STAT_KEYS) {
      const line = b[key];
      expect(line.total).toBeCloseTo(line.sources.reduce((sum, src) => sum + src.amount, 0), 12);
      const rebuilt = line.kind === 'pct' ? line.base * (1 + line.total) : line.base + line.total;
      expect(rebuilt).toBeCloseTo(line.value, 9);
    }
  });

  it('splits damage into the Glock level and the damage passive', () => {
    const d = statBreakdown(SAMPLE).damage;
    expect(d.kind).toBe('pct');
    expect(d.sources).toEqual([
      { id: 'pistol', level: 4, amount: pistolBonus(4).damagePct },
      { id: 'damage', level: 2, amount: PASSIVES.damagePct * 2 },
    ]);
    // Glock 4 = +15% +15% +20%: the user's "+50%" example.
    expect(Math.round(d.sources[0]!.amount * 100)).toBe(50);
  });

  it('splits fire rate into the Glock level and the attack speed passive', () => {
    expect(statBreakdown(SAMPLE).fireRate.sources).toEqual([
      { id: 'pistol', level: 4, amount: pistolBonus(4).attackSpeedPct },
      { id: 'attackSpeed', level: 1, amount: PASSIVES.attackSpeedPct },
    ]);
  });

  it('gives health as flat points, not a percentage', () => {
    const hp = statBreakdown(SAMPLE).maxHp;
    expect(hp.kind).toBe('flat');
    expect(hp.sources).toEqual([{ id: 'hp', level: 3, amount: hpBonus(3) }]);
  });

  it('names only the upgrades that add something', () => {
    const b = statBreakdown(initialLevels());
    for (const key of STAT_KEYS) expect(b[key].sources).toEqual([]);
    expect(b.damage.total).toBe(0);
    // None of these levels raises range or pickup radius (no Range or Pickup Range card taken).
    const max = statBreakdown(SHAPES[2]!);
    expect(max.range.sources).toEqual([]);
    expect(max.pickupRadius.sources).toEqual([]);
  });
});

describe('upgradeSummary', () => {
  it('lists every upgrade once, in the order of the cards', () => {
    expect(upgradeSummary(SAMPLE).map((u) => u.id)).toEqual(PISTOL_ROWS);
    for (const u of upgradeSummary(SAMPLE)) expect(u.max).toBe(MAX_UPGRADE_LEVEL);
  });

  it('gives each upgrade its level and everything it has added so far', () => {
    const byId = Object.fromEntries(upgradeSummary(SAMPLE).map((u) => [u.id, u]));
    expect(byId.pistol).toEqual({
      id: 'pistol',
      level: 4,
      max: MAX_UPGRADE_LEVEL,
      slot: 'hands',
      effects: [
        { stat: 'damage', kind: 'pct', amount: pistolBonus(4).damagePct },
        { stat: 'fireRate', kind: 'pct', amount: pistolBonus(4).attackSpeedPct },
      ],
    });
    expect(byId.hp!.effects).toEqual([{ stat: 'maxHp', kind: 'flat', amount: hpBonus(3) }]);
    expect(byId.hp!.slot).toBeNull();
    expect(byId.move!.effects).toEqual([{ stat: 'moveSpeed', kind: 'pct', amount: PASSIVES.movePct * 2 }]);
  });

  it('shows an upgrade not taken, and the starting Glock, with nothing added', () => {
    const byId = Object.fromEntries(upgradeSummary(initialLevels()).map((u) => [u.id, u]));
    expect(byId.pistol).toMatchObject({ level: 1, effects: [] });
  });

  it('lists only the upgrades taken: one never picked does not give the card away (V2)', () => {
    expect(upgradeSummary(initialLevels()).map((u) => u.id)).toEqual(['pistol']);
    const some: UpgradeLevels = { pistol: 2, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 0, attackSpeed: 3, hp: 0, move: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 };
    expect(upgradeSummary(some).map((u) => u.id)).toEqual(['pistol', 'attackSpeed']);
    for (const u of upgradeSummary(some)) expect(u.level).toBeGreaterThan(0);
  });
});

describe('with the M4A1 Carbine in the hands', () => {
  it('starts the gun values from the rifle base', () => {
    const b = statBreakdown(RIFLED);
    expect(b.damage.base).toBe(RIFLE.damage);
    expect(b.fireRate.base).toBe(RIFLE.fireRate);
    expect(b.range.base).toBe(RIFLE.range);
    expect(b.range.value).toBe(RIFLE.range);
    expect(b.magazine).toMatchObject({ base: RIFLE.magazine, value: RIFLE.magazine });
    expect(b.reloadTime).toMatchObject({ base: RIFLE.reloadSec, value: RIFLE.reloadSec });
  });

  it('credits the gun boosts to the rifle, not the pistol', () => {
    const b = statBreakdown(RIFLED);
    expect(b.damage.sources).toEqual([
      { id: 'rifle', level: 4, amount: weaponBonus('rifle', 4).damagePct },
      { id: 'damage', level: 2, amount: PASSIVES.damagePct * 2 },
    ]);
    expect(b.fireRate.sources[0]).toEqual({ id: 'rifle', level: 4, amount: weaponBonus('rifle', 4).attackSpeedPct });
    expect(b.damage.value).toBeCloseTo(computeStats(RIFLED).damage, 10);
  });

  it('lists the rifle in the hands after the pistol on the belt, which still shows what it adds', () => {
    const rows = upgradeSummary(RIFLED);
    expect(rows.map((u) => u.id)).toEqual(UPGRADE_IDS.filter((id) => RIFLED[id] > 0));
    const byId = Object.fromEntries(rows.map((u) => [u.id, u]));
    expect(byId.pistol).toEqual({
      id: 'pistol',
      level: 4,
      max: MAX_UPGRADE_LEVEL,
      slot: 'belt',
      effects: [
        { stat: 'damage', kind: 'pct', amount: pistolBonus(4).damagePct },
        { stat: 'fireRate', kind: 'pct', amount: pistolBonus(4).attackSpeedPct },
      ],
    });
    expect(byId.rifle).toEqual({
      id: 'rifle',
      level: 4,
      max: MAX_UPGRADE_LEVEL,
      slot: 'hands',
      effects: [
        { stat: 'damage', kind: 'pct', amount: weaponBonus('rifle', 4).damagePct },
        { stat: 'fireRate', kind: 'pct', amount: weaponBonus('rifle', 4).attackSpeedPct },
      ],
    });
  });

  it('with the pistol taken back out, counts the pistol and puts the rifle on the back (U8)', () => {
    const b = statBreakdown(RIFLED, undefined, 'pistol');
    expect(b.damage.base).toBe(PISTOL.damage);
    expect(b.damage.sources[0]).toEqual({ id: 'pistol', level: 4, amount: pistolBonus(4).damagePct });
    expect(b.magazine.base).toBe(PISTOL.magazine);
    expect(b.damage.value).toBeCloseTo(computeStats(RIFLED, undefined, 'pistol').damage, 10);
    const byId = Object.fromEntries(upgradeSummary(RIFLED, 'pistol').map((u) => [u.id, u]));
    expect(byId.pistol!.slot).toBe('hands');
    expect(byId.rifle!.slot).toBe('back');
    expect(byId.rifle!.effects[0]).toEqual({ stat: 'damage', kind: 'pct', amount: weaponBonus('rifle', 4).damagePct });
  });

  it('does not list the rifle before it is taken', () => {
    expect(upgradeSummary(initialLevels()).some((u) => u.id === 'rifle')).toBe(false);
  });
});

describe('supply boosts on the stats screen', () => {
  const BOOSTED = { damagePct: CRATE.boostPct, attackSpeedPct: CRATE.boostPct };

  it('lists a boost in force as its own source, after the upgrades', () => {
    const b = statBreakdown(SAMPLE, BOOSTED);
    expect(b.damage.sources.at(-1)).toEqual({ id: 'supply', level: 0, amount: CRATE.boostPct });
    expect(b.fireRate.sources.at(-1)).toEqual({ id: 'supply', level: 0, amount: CRATE.boostPct });
    expect(b.damage.total).toBeCloseTo(statBreakdown(SAMPLE).damage.total + CRATE.boostPct, 9);
  });

  it('gives the value in play with the boost, as the game does', () => {
    const b = statBreakdown(SAMPLE, BOOSTED);
    const s = computeStats(SAMPLE, BOOSTED);
    expect(b.damage.value).toBe(s.damage);
    expect(b.fireRate.value).toBe(s.fireRate);
  });

  it('shows no supply source when no boost is in force', () => {
    for (const key of STAT_KEYS) {
      expect(statBreakdown(SAMPLE).damage.sources.some((s) => s.id === 'supply'), key).toBe(false);
    }
  });

  it('keeps the boost out of the upgrade list', () => {
    expect(upgradeSummary(SAMPLE).map((u) => u.id)).toEqual(PISTOL_ROWS);
  });
});

describe('Piercing on the stats screen (X3)', () => {
  const PIERCED: UpgradeLevels = { ...RIFLED, piercing: 3 };

  it('lists piercing only once it is taken, and only for a gun it works with', () => {
    expect(shownStatKeys(SAMPLE, 'pistol')).not.toContain('pierce');
    expect(shownStatKeys(RIFLED, 'rifle')).not.toContain('pierce');
    expect(shownStatKeys(PIERCED, 'pistol')).not.toContain('pierce');
    // XP gain and regeneration wait for their own cards (Y2); pellets and the shell time are the shotgun's (Z1).
    expect(shownStatKeys(PIERCED, 'rifle')).toEqual(
      STAT_KEYS.filter((k) => !['xpGain', 'regen', 'pellets', 'shellTime'].includes(k)),
    );
  });

  it('counts the zombies a round passes through from the card, for a high-calibre gun only', () => {
    const rifle = statBreakdown(PIERCED, undefined, 'rifle').pierce;
    expect(rifle).toEqual({
      kind: 'flat',
      base: 0,
      sources: [{ id: 'piercing', level: 3, amount: 3 * PASSIVES.piercePerLevel }],
      total: 3 * PASSIVES.piercePerLevel,
      value: computeStats(PIERCED, undefined, 'rifle').pierce,
    });
    const pistol = statBreakdown(PIERCED, undefined, 'pistol').pierce;
    expect(pistol.sources).toEqual([]);
    expect(pistol.value).toBe(0);
  });

  it('lists the card with what it gives a high-calibre gun, whichever gun is in the hands', () => {
    for (const held of ['pistol', 'rifle'] as const) {
      const row = upgradeSummary(PIERCED, held).find((u) => u.id === 'piercing');
      expect(row).toEqual({
        id: 'piercing',
        level: 3,
        max: MAX_UPGRADE_LEVEL,
        slot: null,
        effects: [{ stat: 'pierce', kind: 'flat', amount: 3 * PASSIVES.piercePerLevel }],
      });
    }
  });
});
