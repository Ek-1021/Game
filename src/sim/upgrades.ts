import type { Rng } from '../core/rng';
import {
  ATTACHMENT_IDS,
  ATTACHMENTS,
  CARD_RARITY,
  INVENTORY,
  MAX_UPGRADE_LEVEL,
  NEW_GUN_LEVEL,
  NEW_GUN_UNLOCK,
  NEW_WEAPON_RARITY,
  NORMAL_RULES,
  RARITY_WEIGHT,
  UPGRADE_IDS,
  WEAPON_IDS,
  WEAPONS,
  type AttachmentId,
  type Rarity,
  type RunRules,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import {
  clampLevel,
  computeStats,
  gunInSlot,
  gunMaxLevel,
  NO_ATTACHMENTS,
  NO_CHEAT,
  NO_SUPPLY,
  type BaseRules,
  type CheatBonus,
  type PlayerStats,
  type SupplyBonus,
  type UpgradeLevels,
} from './stats';

export type UpgradeChoice =
  | { kind: 'upgrade'; id: UpgradeId; from: number; to: number }
  /**
   * A new gun that comes into the hands and starts at `level` (NEW_GUN_LEVEL: each
   * gun levels up on its own, W1). `replaces` is the gun now in the slot it takes,
   * thrown away if the card is taken (Z3); its own level is gone, its attachments
   * and the upgrades acting on it rest until it is owned again (Q2).
   */
  | { kind: 'weapon'; id: WeaponId; level: number; replaces?: WeaponId }
  /** An attachment for the gun in the hands (X7): taken once, no levels. */
  | { kind: 'attachment'; id: AttachmentId }
  | { kind: 'heal' };

const isGun = (id: UpgradeId): id is WeaponId => id in WEAPONS;

/**
 * Upgrades that can still be raised. Every gun owned is upgraded, in the hands
 * or put away (Y1; Eren: "İlla bir şeyin upgrade'i gelmesi için onu kullanıyor
 * olması gerekmesin"): a gun not owned yet is not, its own card brings it.
 */
export function availableUpgrades(levels: UpgradeLevels): UpgradeId[] {
  return UPGRADE_IDS.filter((id) => {
    if (isGun(id)) return levels[id] > 0 && levels[id] < gunMaxLevel(id);
    // Piercing shows only once a gun it works for is owned (X3).
    if (id === 'piercing' && !ownsHighCaliber(levels)) return false;
    return levels[id] < MAX_UPGRADE_LEVEL;
  });
}

/**
 * Guns whose card can be dealt: not owned, with a card rarity (the starting gun
 * has none), in the character's weapon set, the survivor at NEW_GUN_UNLOCK. The gun now in the slot the new
 * one would take is the one it replaces (Z3).
 */
export function availableNewGuns(
  levels: UpgradeLevels,
  playerLevel: number,
  weapons: readonly WeaponId[] = WEAPON_IDS,
): { id: WeaponId; replaces?: WeaponId }[] {
  if (playerLevel < NEW_GUN_UNLOCK.minPlayerLevel) return [];
  const out: { id: WeaponId; replaces?: WeaponId }[] = [];
  for (const id of WEAPON_IDS) {
    if (levels[id] > 0 || NEW_WEAPON_RARITY[id] === null || !weapons.includes(id)) continue;
    const replaces = gunInSlot(levels, WEAPONS[id].slot);
    out.push(replaces ? { id, replaces } : { id });
  }
  return out;
}

/** True when a high-calibre gun (one whose rounds can pierce) is owned. */
export function ownsHighCaliber(levels: UpgradeLevels): boolean {
  return (Object.keys(WEAPONS) as WeaponId[]).some((g) => WEAPONS[g].highCaliber && levels[g] > 0);
}

export interface RollOptions {
  /** Cards to deal (3 by default). */
  count?: number;
  /** The survivor's level: a new gun's card needs NEW_GUN_UNLOCK.minPlayerLevel. */
  playerLevel?: number;
  /** The character's weapon set: only these guns' cards are dealt (every gun by default). */
  weapons?: readonly WeaponId[];
  /** Attachments already taken: they are not dealt again (X7). */
  attachments?: Readonly<Record<AttachmentId, boolean>>;
  /**
   * Attachments used up (Revive, A5): not dealt again either, even if the level
   * cheat took the card back (Eren: "kullanıldıktan sonra da zaten tekrar çıkmasın").
   */
  spent?: Readonly<Partial<Record<AttachmentId, boolean>>>;
  /** What the run's rules keep out of the deal (a challenge's); nothing by default. */
  rules?: Pick<RunRules, 'newGuns' | 'noCards' | 'noAttachments' | 'firstAid'>;
}

type Entry =
  | { kind: 'upgrade'; id: UpgradeId }
  | { kind: 'weapon'; id: WeaponId; replaces?: WeaponId }
  | { kind: 'attachment'; id: AttachmentId };

/** How rare a card is (U7): first aid is common, a new gun its own rarity, an attachment its own, an upgrade its card's. */
export function cardRarity(choice: UpgradeChoice | Entry): Rarity {
  if (choice.kind === 'heal') return 'common';
  if (choice.kind === 'weapon') return NEW_WEAPON_RARITY[choice.id] ?? 'common';
  if (choice.kind === 'attachment') return ATTACHMENTS[choice.id].rarity;
  return CARD_RARITY[choice.id];
}

/**
 * Attachments that can be dealt now: not taken yet and not used up, for a gun
 * owned (in the hands or put away, as upgrades are: Y1; one that fits no gun
 * needs none), and the survivor at the level it asks for.
 */
export function availableAttachments(
  levels: UpgradeLevels,
  playerLevel: number,
  taken: Readonly<Record<AttachmentId, boolean>> | undefined,
  spent?: Readonly<Partial<Record<AttachmentId, boolean>>>,
): AttachmentId[] {
  return ATTACHMENT_IDS.filter((id) => {
    const a = ATTACHMENTS[id];
    if (taken?.[id] || spent?.[id]) return false;
    return (a.gun === null || levels[a.gun] > 0) && playerLevel >= a.minPlayerLevel;
  });
}

/**
 * A card's weight in the draw: its rarity's; a new gun's for a full slot times
 * INVENTORY.fullSlotWeight (Eren: "bunların oranı azalacak envanteri
 * doldurduğumuzda. Ama hiç olmayacak").
 */
export function cardWeight(choice: UpgradeChoice | Entry): number {
  const w = RARITY_WEIGHT[cardRarity(choice)];
  return choice.kind === 'weapon' && choice.replaces ? w * INVENTORY.fullSlotWeight : w;
}

/** Cards in a deal. */
export const DEAL_COUNT = 3;

/** Every card this deal can draw, before any is drawn; each draw weighs what is left (cardWeight). */
export function dealPool(levels: UpgradeLevels, opts: RollOptions = {}): Entry[] {
  const rules = opts.rules ?? NORMAL_RULES;
  const pool: Entry[] = availableUpgrades(levels)
    .filter((id) => !rules.noCards.includes(id))
    .map((id) => ({ kind: 'upgrade', id }));
  if (rules.newGuns) {
    for (const g of availableNewGuns(levels, opts.playerLevel ?? 1, opts.weapons)) pool.push({ kind: 'weapon', ...g });
  }
  for (const id of availableAttachments(levels, opts.playerLevel ?? 1, opts.attachments, opts.spent)) {
    if (!rules.noAttachments.includes(id)) pool.push({ kind: 'attachment', id });
  }
  return pool;
}

/**
 * Weighted draw without replacement. If fewer upgrades remain than `count`,
 * the leftover slots collapse into a single first-aid card, unless the run's
 * rules have none: then fewer cards come, or none at all.
 */
export function rollChoices(levels: UpgradeLevels, rng: Rng, opts: RollOptions = {}): UpgradeChoice[] {
  const count = opts.count ?? DEAL_COUNT;
  const rules = opts.rules ?? NORMAL_RULES;
  const pool = dealPool(levels, opts);
  const out: UpgradeChoice[] = [];
  while (out.length < count && pool.length > 0) {
    const i = rng.weightedIndex(pool.map(cardWeight));
    const [e] = pool.splice(i, 1);
    if (e === undefined) break;
    if (e.kind === 'weapon') {
      out.push(
        e.replaces
          ? { kind: 'weapon', id: e.id, level: NEW_GUN_LEVEL, replaces: e.replaces }
          : { kind: 'weapon', id: e.id, level: NEW_GUN_LEVEL },
      );
    } else if (e.kind === 'attachment') {
      out.push({ kind: 'attachment', id: e.id });
    } else {
      out.push({ kind: 'upgrade', id: e.id, from: levels[e.id], to: levels[e.id] + 1 });
    }
  }
  if (out.length < count && rules.firstAid) out.push({ kind: 'heal' });
  return out;
}

export function applyChoice(levels: UpgradeLevels, choice: UpgradeChoice): UpgradeLevels {
  const next = { ...levels };
  if (choice.kind === 'upgrade') {
    next[choice.id] = Math.min(MAX_UPGRADE_LEVEL, next[choice.id] + 1);
  } else if (choice.kind === 'weapon') {
    // The new gun starts at the card's level, on its own progression (W1, replacing
    // ruling U3-1). The gun it replaces is thrown away with its own level (Z3, Q2);
    // the other slot's gun keeps its level.
    if (choice.replaces) next[choice.replaces] = 0;
    next[choice.id] = Math.max(1, clampLevel(choice.level));
  }
  return next;
}

/** What a swap of guns would change (Z3): the gun thrown away and the gun taken, each as it would be in the hands. */
export interface SwapPreview {
  drop: PlayerStats;
  take: PlayerStats;
}

/**
 * The values of the gun to throw away (as it is now) and of the gun to take
 * (at NEW_GUN_LEVEL, with the levels as they would be after the swap), with
 * the same boosts, cheats, night and attachments in force: what the swap
 * question compares.
 */
export function swapPreview(
  levels: UpgradeLevels,
  take: WeaponId,
  drop: WeaponId,
  supply: Readonly<SupplyBonus> = NO_SUPPLY,
  cheat: Readonly<CheatBonus> = NO_CHEAT,
  night = false,
  attachments: Readonly<Record<AttachmentId, boolean>> = NO_ATTACHMENTS,
  rules: Readonly<BaseRules> = NORMAL_RULES,
): SwapPreview {
  const after = applyChoice(levels, { kind: 'weapon', id: take, level: NEW_GUN_LEVEL, replaces: drop });
  return {
    drop: computeStats(levels, supply, drop, cheat, night, attachments, rules),
    take: computeStats(after, supply, take, cheat, night, attachments, rules),
  };
}
