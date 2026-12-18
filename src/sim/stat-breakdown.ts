/**
 * What the stats screen shows: every player value as its base, the boosts
 * that raise it split by the upgrade they come from, the total of those
 * boosts and the value in play. Pure numbers; the screen only formats them.
 * The values match computeStats exactly (they are read from it), so the
 * screen can never disagree with the game.
 */
import { MAX_UPGRADE_LEVEL, PASSIVES, PLAYER, UPGRADE_IDS, WEAPONS, type UpgradeId } from '../config/balance';
import {
  activeWeapon,
  clampLevel,
  computeStats,
  hpBonus,
  NO_SUPPLY,
  weaponBonus,
  type SupplyBonus,
  type UpgradeLevels,
} from './stats';

export type StatKey = 'damage' | 'fireRate' | 'moveSpeed' | 'maxHp' | 'range' | 'magazine' | 'reloadTime' | 'pickupRadius';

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
];

/**
 * How boosts combine: 'pct' amounts are fractions of the base, summed and
 * applied once (the user rule in stats.ts); 'flat' amounts add units.
 */
export type BoostKind = 'pct' | 'flat';

/** Where a boost comes from: an upgrade, or a supply crate's timed boost. */
export type SourceId = UpgradeId | 'supply';

export interface StatSource {
  id: SourceId;
  /** The upgrade's level (0 for a supply boost). */
  level: number;
  /** A fraction of the base (0.5 = +50%) for 'pct', units for 'flat'. */
  amount: number;
}

export interface StatLine {
  kind: BoostKind;
  base: number;
  /** Upgrades that add something to this value, in card order, then a supply boost in force. */
  sources: StatSource[];
  /** Sum of the sources' amounts. */
  total: number;
  /** The value in play. */
  value: number;
}

export type StatBreakdown = Record<StatKey, StatLine>;

function line(kind: BoostKind, base: number, value: number, sources: StatSource[]): StatLine {
  const kept = sources.filter((s) => s.amount > 0);
  let total = 0;
  for (const s of kept) total += s.amount;
  return { kind, base, sources: kept, total, value };
}

export function statBreakdown(levels: UpgradeLevels, supply: Readonly<SupplyBonus> = NO_SUPPLY): StatBreakdown {
  const stats = computeStats(levels, supply);
  // Only the gun in the hands counts: its base values and its level bonuses.
  const gun = activeWeapon(levels);
  const def = WEAPONS[gun];
  const weapon = weaponBonus(gun, levels[gun]);
  const lv = (id: UpgradeId) => clampLevel(levels[id]);
  return {
    damage: line('pct', def.damage, stats.damage, [
      { id: gun, level: lv(gun), amount: weapon.damagePct },
      { id: 'damage', level: lv('damage'), amount: PASSIVES.damagePct * lv('damage') },
      { id: 'supply', level: 0, amount: supply.damagePct },
    ]),
    fireRate: line('pct', def.fireRate, stats.fireRate, [
      { id: gun, level: lv(gun), amount: weapon.attackSpeedPct },
      { id: 'attackSpeed', level: lv('attackSpeed'), amount: PASSIVES.attackSpeedPct * lv('attackSpeed') },
      { id: 'supply', level: 0, amount: supply.attackSpeedPct },
    ]),
    moveSpeed: line('pct', PLAYER.moveSpeed, stats.moveSpeed, [
      { id: 'move', level: lv('move'), amount: PASSIVES.movePct * lv('move') },
    ]),
    maxHp: line('flat', PLAYER.maxHp, stats.maxHp, [{ id: 'hp', level: lv('hp'), amount: hpBonus(lv('hp')) }]),
    // No upgrade changes these yet; they are listed so the player sees them.
    range: line('pct', def.range, stats.range, []),
    magazine: line('flat', def.magazine, stats.magazine, []),
    reloadTime: line('flat', def.reloadSec, stats.reloadSec, []),
    pickupRadius: line('pct', PLAYER.pickupRadius, PLAYER.pickupRadius, []),
  };
}

export interface UpgradeEffect {
  stat: StatKey;
  kind: BoostKind;
  amount: number;
}

export interface UpgradeSummary {
  id: UpgradeId;
  level: number;
  max: number;
  /** A gun another gun has replaced: its level is kept on record, it adds nothing. */
  replaced: boolean;
  /** Everything this upgrade has added so far (empty when not taken). */
  effects: UpgradeEffect[];
}

/**
 * Each upgrade with its level and what it adds, in card order. The rifle is
 * listed once it is taken (ruling U3-4); the pistol it replaced stays listed.
 */
export function upgradeSummary(levels: UpgradeLevels): UpgradeSummary[] {
  const b = statBreakdown(levels);
  const gun = activeWeapon(levels);
  const ids = UPGRADE_IDS.filter((id) => id !== 'rifle' || gun === 'rifle');
  return ids.map((id) => {
    const effects: UpgradeEffect[] = [];
    for (const stat of STAT_KEYS) {
      const src = b[stat].sources.find((s) => s.id === id);
      if (src) effects.push({ stat, kind: b[stat].kind, amount: src.amount });
    }
    const replaced = id === 'pistol' && gun !== 'pistol';
    return { id, level: clampLevel(levels[id]), max: MAX_UPGRADE_LEVEL, replaced, effects };
  });
}
