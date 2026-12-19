import { PISTOL, SIM } from '../config/balance';
import type { Enemy } from './entities';
import type { SpatialHash } from './spatial-hash';
import type { WorldMap } from './world-map';

const candidates: number[] = [];
const order: { i: number; d2: number }[] = [];

const found: Enemy[] = [];

/**
 * Nearest living zombie within `range` that the player can see. Only the
 * closest few are line-of-sight tested; a zombie hidden behind a building is
 * skipped in favour of the next one in view.
 */
export function findTarget(
  px: number,
  pz: number,
  range: number,
  enemies: readonly Enemy[],
  hash: SpatialHash,
  map: WorldMap,
  seen?: (x: number, z: number) => boolean,
): Enemy | null {
  findTargets(px, pz, range, enemies, hash, map, 1, found, seen);
  return found[0] ?? null;
}

/**
 * Up to `count` of the nearest living zombies in view within `range`,
 * nearest first, into `out` (the dual pistols aim at two: X7). `seen`, when
 * given, leaves out a zombie the survivor cannot see (the night's cone, Y7).
 */
export function findTargets(
  px: number,
  pz: number,
  range: number,
  enemies: readonly Enemy[],
  hash: SpatialHash,
  map: WorldMap,
  count: number,
  out: Enemy[],
  seen?: (x: number, z: number) => boolean,
): Enemy[] {
  out.length = 0;
  candidates.length = 0;
  hash.query(px, pz, range, candidates);
  order.length = 0;
  for (const i of candidates) {
    const e = enemies[i];
    if (!e || !e.alive || e.emerge > 0) continue;
    if (seen && !seen(e.x, e.z)) continue;
    const dx = e.x - px;
    const dz = e.z - pz;
    order.push({ i, d2: dx * dx + dz * dz });
  }
  order.sort((a, b) => a.d2 - b.d2 || a.i - b.i);
  const n = Math.min(order.length, SIM.targetLosChecks);
  for (let k = 0; k < n && out.length < count; k++) {
    const e = enemies[(order[k] as { i: number }).i] as Enemy;
    // Aim only at zombies a bullet can reach: low props in between are shot over.
    if (map.lineOfSight(px, pz, e.x, e.z, PISTOL.shotHeight)) out.push(e);
  }
  return out;
}
