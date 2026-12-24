/**
 * What the stats screen shows: every player value as its base, the boosts
 * that raise it split by the upgrade they come from, the total of those
 * boosts and the value in play. Pure numbers; the screen only formats them.
 * The values match computeStats exactly (they are read from it), so the
 * screen can never disagree with the game.
 */
import {
  AIM_TURN,
  MAX_UPGRADE_LEVEL,
  MILITARY_DRUM,
  NIGHT,
  NORMAL_RULES,
  PASSIVES,
  PIERCE,
  PLAYER,
  UPGRADE_IDS,
  WEAPONS,
  type AttachmentId,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import {
  activeWeapon,
  attachmentActive,
  clampLevel,
  computeStats,
  gunMaxLevel,
  hpBonus,
  NO_ATTACHMENTS,
  NO_CHEAT,
  NO_SUPPLY,
  pierceOf,
  regenAt,
  speedloaderCut,
  weaponBonus,
  type BaseRules,
  type CheatBonus,
  type SupplyBonus,
  type UpgradeLevels,
} from './stats';

export type StatKey =
  | 'damage'
  | 'pellets'
  | 'blastRadius'
  | 'burn'
  | 'fireRate'
  | 'turnSpeed'
  | 'moveSpeed'
  | 'maxHp'
  | 'range'
  | 'magazine'
  | 'tank'
  | 'reloadTime'
  | 'refuelTime'
  | 'shellTime'
  | 'pickupRadius'
  | 'xpGain'
  | 'regen'
  | 'pierce'
  | 'critChance'
  | 'dodge';

/** The values in the order the screen lists them. */
export const STAT_KEYS: readonly StatKey[] = [
  'damage',
  'critChance',
  'pellets',
  'blastRadius',
  'burn',
  'fireRate',
  'turnSpeed',
  'range',
  'magazine',
  'tank',
  'reloadTime',
  'refuelTime',
  'shellTime',
  'pierce',
  'maxHp',
  'regen',
  'dodge',
  'moveSpeed',
  'pickupRadius',
  'xpGain',
];

/**
 * Which way is better for a value (A6): the stats screen shows a value above its
 * base in green and below it in red, the other way round where less is better
 * (a reload that takes less time).
 */
export const LOWER_IS_BETTER: ReadonlySet<StatKey> = new Set<StatKey>(['reloadTime', 'shellTime', 'refuelTime']);

/** How a value stands against its base (A6): better, worse, or the same. */
export type StatTrend = 'better' | 'worse' | 'same';

/**
 * Whether a value in play is better or worse than its base (A6): above it is
 * better, below worse, the other way round for LOWER_IS_BETTER. A difference
 * under a millionth of the base (sums of shares that come back to zero) is the same.
 */
export function statTrend(key: StatKey, line: Pick<StatLine, 'base' | 'value'>): StatTrend {
  const diff = line.value - line.base;
  if (Math.abs(diff) <= 1e-6 * Math.max(1, Math.abs(line.base))) return 'same';
  const up = diff > 0;
  return up !== LOWER_IS_BETTER.has(key) ? 'better' : 'worse';
}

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
  const def = WEAPONS[gun];
  return STAT_KEYS.filter((key) => {
    // The sniper pierces on its own (B1); any other high-calibre gun once the card is taken.
    if (key === 'pierce') return def.highCaliber && (def.pierce > 0 || clampLevel(levels.piercing) > 0);
    if (key === 'xpGain' || key === 'regen') return b[key].sources.length > 0;
    // A gun that fires one round has no pellet count; a gun loaded shell by shell
    // shows the time of one shell in place of the magazine's (Z1).
    // Only rounds count as pellets: the flamethrower's puffs are one burst (B4).
    if (key === 'pellets') return def.projectile === 'round' && def.pellets > 1;
    // A rocket's burst (B3) and a flame's burn (B4) are values of those guns only;
    // a gun fed from a tank shows its litres in place of a magazine.
    if (key === 'blastRadius') return def.blast !== null;
    if (key === 'burn') return def.flame !== null;
    if (key === 'tank') return def.fuelPerShot > 0;
    if (key === 'magazine') return def.fuelPerShot === 0;
    if (key === 'reloadTime') return def.reload === 'magazine' && def.fuelPerShot === 0;
    if (key === 'refuelTime') return def.fuelPerShot > 0;
    if (key === 'shellTime') return def.reload === 'shells';
    return true;
  });
}

/**
 * How boosts combine: 'pct' amounts are fractions of the base, summed and
 * applied once (the user rule in stats.ts); 'flat' amounts add units.
 */
export type BoostKind = 'pct' | 'flat';

/**
 * Where a boost comes from: an upgrade, an attachment (Z4), a supply crate's timed
 * boost, a cheat (V3), the night (Y7), the weight of the gun in the hands (B6), or
 * the piercing past PIERCE.max that the sniper turns into damage (B1).
 */
export type SourceId = UpgradeId | AttachmentId | 'supply' | 'cheat' | 'night' | 'weight' | 'pierceOverflow';

export interface StatSource {
  id: SourceId;
  /** The upgrade's level (0 for a supply boost or a cheat). */
  level: number;
  /** A fraction of the base (0.5 = +50%) for 'pct', units for 'flat'; only a cheat or a gun's weight can be negative. */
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
  attachments: Readonly<Record<AttachmentId, boolean>> = NO_ATTACHMENTS,
  rules: Readonly<BaseRules> = NORMAL_RULES,
): StatBreakdown {
  const stats = computeStats(levels, supply, held, cheat, night, attachments, rules);
  // Only the gun in the hands counts: its base values and its level bonuses.
  const gun = stats.weapon;
  const def = WEAPONS[gun];
  const weapon = weaponBonus(gun, levels[gun]);
  const lv = (id: UpgradeId) => clampLevel(levels[id]);
  const pierce = pierceOf(gun, levels);
  // What each source adds to the piercing in play, capped at PIERCE.max: the
  // gun's own first (the sniper's, B1), then the card's; the rest is overflow.
  const ownPierce = Math.min(PIERCE.max, pierce.own);
  const cardPierce = Math.min(pierce.card, PIERCE.max - ownPierce);
  return {
    // For a shotgun, the damage of one pellet.
    damage: line('pct', def.damage * rules.damage, stats.damage, [
      { id: gun, level: lv(gun), amount: weapon.damagePct },
      { id: 'damage', level: lv('damage'), amount: PASSIVES.damagePct * lv('damage') },
      { id: 'pierceOverflow', level: 0, amount: pierce.overflow * PIERCE.overflowDamagePct },
      { id: 'supply', level: 0, amount: supply.damagePct },
      { id: 'cheat', level: 0, amount: cheat.damagePct },
    ]),
    // The rocket's burst (B3): its radius grows with the launcher's levels.
    blastRadius: line('pct', def.blast?.radius ?? 0, stats.blast?.radius ?? 0, [
      { id: gun, level: lv(gun), amount: def.blast ? weapon.blastRadiusPct : 0 },
    ]),
    // A burning zombie's loss each second (B4): a share of the burst's damage,
    // so it grows with every damage boost in the same sum.
    burn: line(
      'pct',
      def.flame ? (def.damage * rules.damage * def.flame.burnTickShare) / def.flame.burnTickSec : 0,
      stats.flame ? stats.flame.burnTick / stats.flame.burnTickSec : 0,
      def.flame
        ? [
            { id: gun, level: lv(gun), amount: weapon.damagePct },
            { id: 'damage', level: lv('damage'), amount: PASSIVES.damagePct * lv('damage') },
            { id: 'supply', level: 0, amount: supply.damagePct },
            { id: 'cheat', level: 0, amount: cheat.damagePct },
          ]
        : [],
    ),
    pellets: line('flat', def.pellets, stats.pellets, [{ id: gun, level: lv(gun), amount: weapon.pellets }]),
    fireRate: line('pct', def.fireRate, stats.fireRate, [
      { id: gun, level: lv(gun), amount: weapon.attackSpeedPct },
      { id: 'attackSpeed', level: lv('attackSpeed'), amount: PASSIVES.attackSpeedPct * lv('attackSpeed') },
      { id: 'supply', level: 0, amount: supply.attackSpeedPct },
      { id: 'cheat', level: 0, amount: cheat.attackSpeedPct },
    ]),
    // Radians a second here; the screen shows degrees.
    turnSpeed: line('pct', AIM_TURN.baseRate * def.turnFactor, stats.turnRate, [
      { id: 'cheat', level: 0, amount: cheat.turnPct },
    ]),
    moveSpeed: line('pct', PLAYER.moveSpeed, stats.moveSpeed, [
      { id: 'move', level: lv('move'), amount: PASSIVES.movePct * lv('move') },
      { id: 'weight', level: 0, amount: def.carryMovePct },
      { id: 'cheat', level: 0, amount: cheat.movePct },
    ]),
    maxHp: line('flat', rules.maxHp, stats.maxHp, [
      { id: 'hp', level: lv('hp'), amount: hpBonus(lv('hp')) },
      { id: 'cheat', level: 0, amount: cheat.maxHp },
    ]),
    // The shotgun's levels lengthen its range a little (Q3), the Range card every gun's (A4).
    range: line('pct', def.range, stats.range, [
      { id: gun, level: lv(gun), amount: weapon.rangePct },
      { id: 'range', level: lv('range'), amount: PASSIVES.rangePct * lv('range') },
      { id: 'cheat', level: 0, amount: cheat.rangePct },
    ]),
    // Litres in a full tank, for a gun fed from one (B4): no upgrade changes it.
    tank: line('flat', def.magazine * def.fuelPerShot, stats.magazine * stats.fuelPerShot, []),
    magazine: line('flat', def.magazine, stats.magazine, [
      {
        id: 'militaryDrum',
        level: 0,
        amount: gun === 'rifle' && attachmentActive('militaryDrum', levels, attachments) ? MILITARY_DRUM.magazine - def.magazine : 0,
      },
    ]),
    // One of the two is listed, by how the gun reloads; no upgrade changes a
    // magazine's time, the Speedloader a shell's (A1), in seconds taken off.
    reloadTime: line('flat', def.reloadSec, stats.reloadSec, []),
    // Refilling a tank (B4) in place of changing a magazine.
    refuelTime: line('flat', def.reloadSec, stats.reloadSec, []),
    shellTime: line('flat', def.reloadSec, stats.reloadSec, [
      { id: 'speedloader', level: 0, amount: -def.reloadSec * speedloaderCut(gun, levels, attachments) },
    ]),
    pickupRadius: line('pct', PLAYER.pickupRadius, stats.pickupRadius, [
      { id: 'pickup', level: lv('pickup'), amount: PASSIVES.pickupPct * lv('pickup') },
      { id: 'cheat', level: 0, amount: cheat.pickupPct },
    ]),
    // What an orb's XP counts for: 1 as dropped.
    xpGain: line('pct', 1, stats.xpGain, [
      { id: 'xpGain', level: lv('xpGain'), amount: PASSIVES.xpGainPct * lv('xpGain') },
      { id: 'night', level: 0, amount: night ? NIGHT.xpBonusPct : 0 },
      { id: 'supply', level: 0, amount: supply.xpGainPct },
      { id: 'cheat', level: 0, amount: cheat.xpGainPct },
    ]),
    regen: line('flat', 0, stats.regen, [
      { id: 'regen', level: lv('regen'), amount: regenAt(lv('regen')) },
      { id: 'cheat', level: 0, amount: cheat.regen },
    ]),
    // Zombies a round passes through, for a high-calibre gun only: the sniper's
    // own (1 at level 1, its levels add the rest, B1) and the Piercing card's,
    // at most PIERCE.max together; the rest turns into damage (above).
    pierce: line('flat', def.highCaliber ? Math.min(def.pierce, ownPierce) : 0, stats.pierce, [
      { id: gun, level: lv(gun), amount: def.highCaliber ? ownPierce - Math.min(def.pierce, ownPierce) : 0 },
      { id: 'piercing', level: lv('piercing'), amount: def.highCaliber ? cardPierce : 0 },
    ]),
    // Chances (A2, A3): points of 1 added to the survivor's own.
    critChance: line('flat', PLAYER.critChance, stats.critChance, [
      { id: 'crit', level: lv('crit'), amount: PASSIVES.critPct * lv('crit') },
      { id: 'cheat', level: 0, amount: cheat.critChance },
    ]),
    dodge: line('flat', PLAYER.dodge, stats.dodge, [
      { id: 'dodge', level: lv('dodge'), amount: PASSIVES.dodgePct * lv('dodge') },
      { id: 'cheat', level: 0, amount: cheat.dodge },
    ]),
  };
}

export interface UpgradeEffect {
  stat: StatKey;
  kind: BoostKind;
  amount: number;
}

/** Where an owned gun is (U8): in the hands, a light gun on the belt, a heavy gun on the back. */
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

/** Where a gun is put away: a light gun on the belt, a heavy one on the back. */
export function stowedAt(gun: WeaponId): 'belt' | 'back' {
  return WEAPONS[gun].slot === 'light' ? 'belt' : 'back';
}

function isGun(id: UpgradeId): id is WeaponId {
  return id in WEAPONS;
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
      if (bonus.pellets > 0) effects.push({ stat: 'pellets', kind: 'flat', amount: bonus.pellets });
      if (bonus.rangePct > 0) effects.push({ stat: 'range', kind: 'pct', amount: bonus.rangePct });
      if (bonus.pierce > 0) effects.push({ stat: 'pierce', kind: 'flat', amount: bonus.pierce });
      if (bonus.blastRadiusPct > 0) effects.push({ stat: 'blastRadius', kind: 'pct', amount: bonus.blastRadiusPct });
    } else if (id === 'piercing') {
      // Listed as what it gives a high-calibre gun, even with the pistol in the hands (it never works there).
      effects.push({ stat: 'pierce', kind: 'flat', amount: PASSIVES.piercePerLevel * level });
    } else {
      for (const stat of STAT_KEYS) {
        const src = b[stat].sources.find((s) => s.id === id);
        if (src) effects.push({ stat, kind: b[stat].kind, amount: src.amount });
      }
    }
    const slot = !isGun(id) ? null : id === inHands ? 'hands' : stowedAt(id);
    return { id, level, max: isGun(id) ? gunMaxLevel(id) : MAX_UPGRADE_LEVEL, slot, effects };
  });
}
