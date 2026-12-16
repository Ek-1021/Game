import type { Rng } from '../core/rng';
import { MAX_UPGRADE_LEVEL, UPGRADE_IDS, UPGRADE_WEIGHTS, type UpgradeId } from '../config/balance';
import type { UpgradeLevels } from './stats';

export type UpgradeChoice =
  | { kind: 'upgrade'; id: UpgradeId; from: number; to: number }
  | { kind: 'heal' };

export function availableUpgrades(levels: UpgradeLevels): UpgradeId[] {
  return UPGRADE_IDS.filter((id) => levels[id] < MAX_UPGRADE_LEVEL);
}

/**
 * Weighted draw without replacement. If fewer upgrades remain than `count`,
 * the leftover slots collapse into a single first-aid card.
 */
export function rollChoices(levels: UpgradeLevels, rng: Rng, count = 3): UpgradeChoice[] {
  const pool = availableUpgrades(levels);
  const out: UpgradeChoice[] = [];
  while (out.length < count && pool.length > 0) {
    const i = rng.weightedIndex(pool.map((id) => UPGRADE_WEIGHTS[id]));
    const [id] = pool.splice(i, 1);
    if (id === undefined) break;
    out.push({ kind: 'upgrade', id, from: levels[id], to: levels[id] + 1 });
  }
  if (out.length < count) out.push({ kind: 'heal' });
  return out;
}

export function applyChoice(levels: UpgradeLevels, choice: UpgradeChoice): UpgradeLevels {
  const next = { ...levels };
  if (choice.kind === 'upgrade') {
    next[choice.id] = Math.min(MAX_UPGRADE_LEVEL, next[choice.id] + 1);
  }
  return next;
}
