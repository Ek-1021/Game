/**
 * The difficulty in force at a moment of the run (W4): the DIFFICULTY row of
 * the minute, moved smoothly toward the next minute's row by how far into the
 * minute the run is. A minute mark is never a step, and after the last row
 * the curve holds.
 */
import { DIFFICULTY, type DifficultyRow } from '../config/balance';

const KEYS: readonly (keyof DifficultyRow)[] = [
  'hpMul',
  'damageMul',
  'speedMul',
  'targetAlive',
  'perSec',
  'spitterShare',
  'runnerShare',
  'exploderShare',
  'tankShare',
  'surge',
];

/** The difficulty `minutes` into the run (fractional); counts are left fractional for the caller to round. */
export function difficultyAt(minutes: number): DifficultyRow {
  const last = DIFFICULTY.length - 1;
  const m = Math.max(0, Math.min(last, minutes));
  const i = Math.min(last - 1, Math.floor(m));
  const f = m - i;
  const a = DIFFICULTY[i] as DifficultyRow;
  const b = DIFFICULTY[i + 1] as DifficultyRow;
  const out = {} as DifficultyRow;
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * f;
  return out;
}
