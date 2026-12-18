import type { Rng } from '../core/rng';
import {
  MAX_UPGRADE_LEVEL,
  RIFLE_UNLOCK,
  UPGRADE_IDS,
  UPGRADE_WEIGHTS,
  type UpgradeId,
} from '../config/balance';
import { activeWeapon, clampLevel, type UpgradeLevels } from './stats';

export type UpgradeChoice =
  | { kind: 'upgrade'; id: UpgradeId; from: number; to: number }
  /** A new gun that replaces the one in the hands and starts at `level` (the old gun's). */
  | { kind: 'weapon'; id: 'rifle'; level: number }
  | { kind: 'heal' };

/**
 * Upgrades that can still be raised. Of the two weapons only the one in the
 * hands is upgraded: the pistol until the rifle replaces it, then the rifle.
 */
export function availableUpgrades(levels: UpgradeLevels): UpgradeId[] {
  const weapon = activeWeapon(levels);
  return UPGRADE_IDS.filter((id) => {
    if (id === 'pistol' && weapon !== 'pistol') return false;
    if (id === 'rifle' && weapon !== 'rifle') return false;
    return levels[id] < MAX_UPGRADE_LEVEL;
  });
}

export interface RollOptions {
  /** Cards to deal (3 by default). */
  count?: number;
  /** The survivor's level: the new weapon card needs RIFLE_UNLOCK.minPlayerLevel. */
  playerLevel?: number;
}

type Entry = { kind: 'upgrade'; id: UpgradeId } | { kind: 'weapon' };

/**
 * Weighted draw without replacement. If fewer upgrades remain than `count`,
 * the leftover slots collapse into a single first-aid card.
 */
export function rollChoices(levels: UpgradeLevels, rng: Rng, opts: RollOptions = {}): UpgradeChoice[] {
  const count = opts.count ?? 3;
  const pool: Entry[] = availableUpgrades(levels).map((id) => ({ kind: 'upgrade', id }));
  if (activeWeapon(levels) === 'pistol' && (opts.playerLevel ?? 1) >= RIFLE_UNLOCK.minPlayerLevel) {
    pool.push({ kind: 'weapon' });
  }
  const out: UpgradeChoice[] = [];
  while (out.length < count && pool.length > 0) {
    const i = rng.weightedIndex(pool.map((e) => (e.kind === 'weapon' ? RIFLE_UNLOCK.weight : UPGRADE_WEIGHTS[e.id])));
    const [e] = pool.splice(i, 1);
    if (e === undefined) break;
    if (e.kind === 'weapon') {
      out.push({ kind: 'weapon', id: 'rifle', level: Math.max(1, clampLevel(levels.pistol)) });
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
    // The rifle keeps the pistol's level (ruling U3-1); the pistol stays on record.
    next.rifle = Math.max(1, clampLevel(next.pistol));
  }
  return next;
}
