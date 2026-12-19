/**
 * What the stats screen shows: every player value as its base, the boosts
 * that raise it split by the upgrade they come from, the total of those
 * boosts and the value in play. Pure numbers; the screen only formats them.
 * The values match computeStats exactly (they are read from it), so the
 * screen can never disagree with the game.
 */
import { MAX_UPGRADE_LEVEL, NIGHT, PASSIVES, PLAYER, UPGRADE_IDS, WEAPONS, type UpgradeId, type WeaponId } from '../config/balance';
import {
  activeWeapon,
  clampLevel,
  computeStats,
  hpBonus,
  NO_CHEAT,
  NO_SUPPLY,
  regenAt,
  weaponBonus,
  type CheatBonus,
  type SupplyBonus,
  type UpgradeLevels,
} from './stats';

export type StatKey =
  | 'damage'
  | 'fireRate'
  | 'moveSpeed'
  | 'maxHp'
  | 'range'
  | 'magazine'
  | 'reloadTime'
  | 'pickupRadius'
  | 'xpGain'
  | 'regen'
  | 'pierce';

/** The values in the order the screen lists them. */
export const STAT_KEYS: readonly StatKey[] = [
  'damage',
  'fireRate',
  'moveSpeed',
  'maxHp',
  'range',
  'magazine',
  'reloadTime',
  'pickupRadius',
  'xpGain',
  'regen',
  'pierce',
];

/**
 * The values the stats screen lists for a gun: all of them, but piercing only
 * once it is taken and only for a gun it works with (X3), and XP gain and
 * regeneration (Y2) only once something raises them, so the screen never
 * shows a value no card has touched (the V2 rule against giving cards away).
 * `b` is the breakdown the screen shows (by default the one with no boost).
 */
export function shownStatKeys(
  levels: UpgradeLevels,
  gun: WeaponId,
  b: StatBreakdown = statBreakdown(levels, NO_SUPPLY, gun),
): StatKey[] {
  return STAT_KEYS.filter((key) => {
    if (key === 'pierce') return WEAPONS[gun].highCaliber && clampLevel(levels.piercing) > 0;
    if (key === 'xpGain' || key === 'regen') return b[key].sources.length > 0;
    return true;
  });
}

/**
 * How boosts combine: 'pct' amounts are fractions of the base, summed and
 * applied once (the user rule in stats.ts); 'flat' amounts add units.
 */
export type BoostKind = 'pct' | 'flat';

/** Where a boost comes from: an upgrade, a supply crate's timed boost, a cheat (V3), or the night (Y7). */
export type SourceId = UpgradeId | 'supply' | 'cheat' | 'night';

export interface StatSource {
  id: SourceId;
  /** The upgrade's level (0 for a supply boost or a cheat). */
  level: number;
  /** A fraction of the base (0.5 = +50%) for 'pct', units for 'flat'; only a cheat can be negative. */
  amount: number;
}

export interface StatLine {
  kind: BoostKind;
  base: number;
  /** Upgrades that add something to this value, in card order, then a supply boost and a cheat in force. */
  sources: StatSource[];
  /** Sum of the sources' amounts. */
  total: number;
  /** The value in play. */
  value: number;
}

export type StatBreakdown = Record<StatKey, StatLine>;

function line(kind: BoostKind, base: number, value: number, sources: StatSource[]): StatLine {
  const kept = sources.filter((s) => s.amount !== 0);
  let total = 0;
  for (const s of kept) total += s.amount;
  return { kind, base, sources: kept, total, value };
}

export function statBreakdown(
  levels: UpgradeLevels,
  supply: Readonly<SupplyBonus> = NO_SUPPLY,
  held: WeaponId = activeWeapon(levels),
  cheat: Readonly<CheatBonus> = NO_CHEAT,
  night = false,
): StatBreakdown {
  const stats = computeStats(levels, supply, held, cheat, night);
  // Only the gun in the hands counts: its base values and its level bonuses.
  const gun = stats.weapon;
  const def = WEAPONS[gun];
  const weapon = weaponBonus(gun, levels[gun]);
  const lv = (id: UpgradeId) => clampLevel(levels[id]);
  return {
    damage: line('pct', def.damage, stats.damage, [
      { id: gun, level: lv(gun), amount: weapon.damagePct },
      { id: 'damage', level: lv('damage'), amount: PASSIVES.damagePct * lv('damage') },
      { id: 'supply', level: 0, amount: supply.damagePct },
      { id: 'cheat', level: 0, amount: cheat.damagePct },
    ]),
    fireRate: line('pct', def.fireRate, stats.fireRate, [
      { id: gun, level: lv(gun), amount: weapon.attackSpeedPct },
      { id: 'attackSpeed', level: lv('attackSpeed'), amount: PASSIVES.attackSpeedPct * lv('attackSpeed') },
      { id: 'supply', level: 0, amount: supply.attackSpeedPct },
      { id: 'cheat', level: 0, amount: cheat.attackSpeedPct },
    ]),
    moveSpeed: line('pct', PLAYER.moveSpeed, stats.moveSpeed, [
      { id: 'move', level: lv('move'), amount: PASSIVES.movePct * lv('move') },
      { id: 'cheat', level: 0, amount: cheat.movePct },
    ]),
    maxHp: line('flat', PLAYER.maxHp, stats.maxHp, [
      { id: 'hp', level: lv('hp'), amount: hpBonus(lv('hp')) },
      { id: 'cheat', level: 0, amount: cheat.maxHp },
    ]),
    // No upgrade changes these yet; they are listed so the player sees them.
    range: line('pct', def.range, stats.range, []),
    magazine: line('flat', def.magazine, stats.magazine, []),
    reloadTime: line('flat', def.reloadSec, stats.reloadSec, []),
    pickupRadius: line('pct', PLAYER.pickupRadius, stats.pickupRadius, [
      { id: 'pickup', level: lv('pickup'), amount: PASSIVES.pickupPct * lv('pickup') },
      { id: 'cheat', level: 0, amount: cheat.pickupPct },
    ]),
    // What an orb's XP counts for: 1 as dropped.
    xpGain: line('pct', 1, stats.xpGain, [
      { id: 'xpGain', level: lv('xpGain'), amount: PASSIVES.xpGainPct * lv('xpGain') },
      { id: 'night', level: 0, amount: night ? NIGHT.xpBonusPct : 0 },
      { id: 'cheat', level: 0, amount: cheat.xpGainPct },
    ]),
    regen: line('flat', 0, stats.regen, [
      { id: 'regen', level: lv('regen'), amount: regenAt(lv('regen')) },
      { id: 'cheat', level: 0, amount: cheat.regen },
    ]),
    // Zombies a round passes through: only the Piercing card adds any, and only for a high-calibre gun.
    pierce: line('flat', 0, stats.pierce, [
      { id: 'piercing', level: lv('piercing'), amount: def.highCaliber ? PASSIVES.piercePerLevel * lv('piercing') : 0 },
    ]),
  };
}

export interface UpgradeEffect {
  stat: StatKey;
  kind: BoostKind;
  amount: number;
}

/** Where an owned gun is (U8): in the hands, the pistol on the belt, the rifle on the back. */
export type GunSlot = 'hands' | 'belt' | 'back';

export interface UpgradeSummary {
  id: UpgradeId;
  level: number;
  max: number;
  /** Where the gun is, for a gun that is owned; null for anything else. */
  slot: GunSlot | null;
  /**
   * Everything this upgrade has added so far (empty for a gun at level 1).
   * A gun put away lists what it adds once it is back in the hands.
   */
  effects: UpgradeEffect[];
}

const STOWED: Record<WeaponId, GunSlot> = { pistol: 'belt', rifle: 'back' };

function isGun(id: UpgradeId): id is WeaponId {
  return id === 'pistol' || id === 'rifle';
}

/**
 * Each upgrade taken, with its level and what it adds, in card order. An
 * upgrade never picked is not listed (V2: the stats screen must not give
 * away which cards exist), so the rifle comes once it is taken (ruling
 * U3-4), after the pistol, and a gun put away stays listed (U8-3).
 */
export function upgradeSummary(levels: UpgradeLevels, held: WeaponId = activeWeapon(levels)): UpgradeSummary[] {
  const b = statBreakdown(levels, NO_SUPPLY, held);
  const inHands = computeStats(levels, NO_SUPPLY, held).weapon;
  const ids = UPGRADE_IDS.filter((id) => clampLevel(levels[id]) > 0);
  return ids.map((id) => {
    const level = clampLevel(levels[id]);
    const effects: UpgradeEffect[] = [];
    if (isGun(id)) {
      const bonus = weaponBonus(id, level);
      if (bonus.damagePct > 0) effects.push({ stat: 'damage', kind: 'pct', amount: bonus.damagePct });
      if (bonus.attackSpeedPct > 0) effects.push({ stat: 'fireRate', kind: 'pct', amount: bonus.attackSpeedPct });
    } else if (id === 'piercing') {
      // Listed as what it gives a high-calibre gun, even with the pistol in the hands (it never works there).
      effects.push({ stat: 'pierce', kind: 'flat', amount: PASSIVES.piercePerLevel * level });
    } else {
      for (const stat of STAT_KEYS) {
        const src = b[stat].sources.find((s) => s.id === id);
        if (src) effects.push({ stat, kind: b[stat].kind, amount: src.amount });
      }
    }
    const slot = !isGun(id) ? null : id === inHands ? 'hands' : STOWED[id];
    return { id, level, max: MAX_UPGRADE_LEVEL, slot, effects };
  });
}
