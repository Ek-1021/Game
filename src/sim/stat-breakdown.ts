/**
 * What the stats screen shows: every player value as its base, the boosts
 * that raise it split by the upgrade they come from, the total of those
 * boosts and the value in play. Pure numbers; the screen only formats them.
 * The values match computeStats exactly (they are read from it), so the
 * screen can never disagree with the game.
 */
import { MAX_UPGRADE_LEVEL, PASSIVES, PISTOL, PLAYER, UPGRADE_IDS, type UpgradeId } from '../config/balance';
import { clampLevel, computeStats, hpBonus, pistolBonus, type UpgradeLevels } from './stats';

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

export interface StatSource {
  id: UpgradeId;
  level: number;
  /** A fraction of the base (0.5 = +50%) for 'pct', units for 'flat'. */
  amount: number;
}

export interface StatLine {
  kind: BoostKind;
  base: number;
  /** Upgrades that add something to this value, in card order. */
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

export function statBreakdown(levels: UpgradeLevels): StatBreakdown {
  const stats = computeStats(levels);
  const weapon = pistolBonus(levels.pistol);
  const lv = (id: UpgradeId) => clampLevel(levels[id]);
  return {
    damage: line('pct', PISTOL.damage, stats.damage, [
      { id: 'pistol', level: lv('pistol'), amount: weapon.damagePct },
      { id: 'damage', level: lv('damage'), amount: PASSIVES.damagePct * lv('damage') },
    ]),
    fireRate: line('pct', PISTOL.fireRate, stats.fireRate, [
      { id: 'pistol', level: lv('pistol'), amount: weapon.attackSpeedPct },
      { id: 'attackSpeed', level: lv('attackSpeed'), amount: PASSIVES.attackSpeedPct * lv('attackSpeed') },
    ]),
    moveSpeed: line('pct', PLAYER.moveSpeed, stats.moveSpeed, [
      { id: 'move', level: lv('move'), amount: PASSIVES.movePct * lv('move') },
    ]),
    maxHp: line('flat', PLAYER.maxHp, stats.maxHp, [{ id: 'hp', level: lv('hp'), amount: hpBonus(lv('hp')) }]),
    // No upgrade changes these yet; they are listed so the player sees them.
    range: line('pct', PISTOL.range, PISTOL.range, []),
    magazine: line('flat', PISTOL.magazine, stats.magazine, []),
    reloadTime: line('flat', PISTOL.reloadSec, stats.reloadSec, []),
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
  /** Everything this upgrade has added so far (empty when not taken). */
  effects: UpgradeEffect[];
}

/** Each upgrade with its level and what it adds, in card order. */
export function upgradeSummary(levels: UpgradeLevels): UpgradeSummary[] {
  const b = statBreakdown(levels);
  return UPGRADE_IDS.map((id) => {
    const effects: UpgradeEffect[] = [];
    for (const stat of STAT_KEYS) {
      const src = b[stat].sources.find((s) => s.id === id);
      if (src) effects.push({ stat, kind: b[stat].kind, amount: src.amount });
    }
    return { id, level: clampLevel(levels[id]), max: MAX_UPGRADE_LEVEL, effects };
  });
}
