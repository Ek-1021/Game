import type { Rng } from '../core/rng';
import {
  ATTACHMENT_IDS,
  ATTACHMENTS,
  CARD_RARITY,
  MAX_UPGRADE_LEVEL,
  NEW_GUN_LEVEL,
  NEW_WEAPON_RARITY,
  RARITY_WEIGHT,
  RIFLE_UNLOCK,
  UPGRADE_IDS,
  WEAPONS,
  type AttachmentId,
  type Rarity,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import { activeWeapon, clampLevel, type UpgradeLevels } from './stats';

export type UpgradeChoice =
  | { kind: 'upgrade'; id: UpgradeId; from: number; to: number }
  /** A new gun that comes into the hands and starts at `level` (NEW_GUN_LEVEL: each gun levels up on its own, W1). */
  | { kind: 'weapon'; id: 'rifle'; level: number }
  /** An attachment for the gun in the hands (X7): taken once, no levels. */
  | { kind: 'attachment'; id: AttachmentId }
  | { kind: 'heal' };

const isGun = (id: UpgradeId): id is WeaponId => id in WEAPONS;

/**
 * Upgrades that can still be raised. Of the guns, only the one in the hands
 * (`held`) is upgraded (ruling U8-1): the put-away gun keeps its level, and
 * switching to it brings its cards back.
 */
export function availableUpgrades(levels: UpgradeLevels, held: WeaponId = activeWeapon(levels)): UpgradeId[] {
  return UPGRADE_IDS.filter((id) => {
    if (isGun(id) && (id !== held || levels[id] <= 0)) return false;
    // Piercing shows only once a gun it works for is owned (X3).
    if (id === 'piercing' && !ownsHighCaliber(levels)) return false;
    return levels[id] < MAX_UPGRADE_LEVEL;
  });
}

/** True when a high-calibre gun (one whose rounds can pierce) is owned. */
export function ownsHighCaliber(levels: UpgradeLevels): boolean {
  return (Object.keys(WEAPONS) as WeaponId[]).some((g) => WEAPONS[g].highCaliber && levels[g] > 0);
}

export interface RollOptions {
  /** Cards to deal (3 by default). */
  count?: number;
  /** The survivor's level: the new weapon card needs RIFLE_UNLOCK.minPlayerLevel. */
  playerLevel?: number;
  /** The gun in the hands, whose upgrade card is dealt (the best owned gun by default). */
  held?: WeaponId;
  /** Attachments already taken: they are not dealt again (X7). */
  attachments?: Readonly<Record<AttachmentId, boolean>>;
}

type Entry = { kind: 'upgrade'; id: UpgradeId } | { kind: 'weapon'; id: 'rifle' } | { kind: 'attachment'; id: AttachmentId };

/** How rare a card is (U7): first aid is common, a new gun its own rarity, an attachment its own, an upgrade its card's. */
export function cardRarity(choice: UpgradeChoice | Entry): Rarity {
  if (choice.kind === 'heal') return 'common';
  if (choice.kind === 'weapon') return NEW_WEAPON_RARITY[choice.id];
  if (choice.kind === 'attachment') return ATTACHMENTS[choice.id].rarity;
  return CARD_RARITY[choice.id];
}

/**
 * Attachments that can be dealt now: not taken yet, for the gun in the
 * hands, and the survivor at the level it asks for.
 */
export function availableAttachments(
  held: WeaponId,
  playerLevel: number,
  taken: Readonly<Record<AttachmentId, boolean>> | undefined,
): AttachmentId[] {
  return ATTACHMENT_IDS.filter((id) => {
    const a = ATTACHMENTS[id];
    return !taken?.[id] && a.gun === held && playerLevel >= a.minPlayerLevel;
  });
}

/** A card's weight in the draw: its rarity's, nothing else. */
export function cardWeight(choice: UpgradeChoice | Entry): number {
  return RARITY_WEIGHT[cardRarity(choice)];
}

/**
 * Weighted draw without replacement. If fewer upgrades remain than `count`,
 * the leftover slots collapse into a single first-aid card.
 */
export function rollChoices(levels: UpgradeLevels, rng: Rng, opts: RollOptions = {}): UpgradeChoice[] {
  const count = opts.count ?? 3;
  const pool: Entry[] = availableUpgrades(levels, opts.held).map((id) => ({ kind: 'upgrade', id }));
  if (levels.rifle <= 0 && (opts.playerLevel ?? 1) >= RIFLE_UNLOCK.minPlayerLevel) {
    pool.push({ kind: 'weapon', id: 'rifle' });
  }
  for (const id of availableAttachments(opts.held ?? activeWeapon(levels), opts.playerLevel ?? 1, opts.attachments)) {
    pool.push({ kind: 'attachment', id });
  }
  const out: UpgradeChoice[] = [];
  while (out.length < count && pool.length > 0) {
    const i = rng.weightedIndex(pool.map(cardWeight));
    const [e] = pool.splice(i, 1);
    if (e === undefined) break;
    if (e.kind === 'weapon') {
      out.push({ kind: 'weapon', id: 'rifle', level: NEW_GUN_LEVEL });
    } else if (e.kind === 'attachment') {
      out.push({ kind: 'attachment', id: e.id });
    } else {
      out.push({ kind: 'upgrade', id: e.id, from: levels[e.id], to: levels[e.id] + 1 });
    }
  }
  if (out.length < count) out.push({ kind: 'heal' });
  return out;
}

export function applyChoice(levels: UpgradeLevels, choice: UpgradeChoice): UpgradeLevels {
  const next = { ...levels };
  if (choice.kind === 'upgrade') {
    next[choice.id] = Math.min(MAX_UPGRADE_LEVEL, next[choice.id] + 1);
  } else if (choice.kind === 'weapon') {
    // The new gun starts at the card's level, on its own progression (W1, replacing
    // ruling U3-1); the pistol keeps its level on record.
    next[choice.id] = Math.max(1, clampLevel(choice.level));
  }
  return next;
}
