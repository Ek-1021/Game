/**
 * Developer helpers reachable only with ?debug in the URL.
 * (Task 17 adds the keyboard shortcuts and the FPS readout here.)
 */
import { Rng } from '../core/rng';
import type { Run } from '../sim/run';

/** Share of walkers in a debug crowd (the rest are spitters). */
const DEBUG_WALKER_SHARE = 0.8;
const RING_MIN = 2.5;
const RING_MAX = 10;

/** Places `n` zombies on walkable ground around the survivor (stress tests, screenshots). */
export function spawnDebugCrowd(run: Run, n: number, seed = 7): void {
  const rng = new Rng(seed);
  const p = run.player;
  let placed = 0;
  for (let tries = 0; placed < n && tries < n * 20; tries++) {
    const ang = rng.range(0, Math.PI * 2);
    // Uniform over the ring's area.
    const r = Math.sqrt(rng.range(RING_MIN * RING_MIN, RING_MAX * RING_MAX));
    const spot = run.map.findWalkableNear(p.x + Math.sin(ang) * r, p.z + Math.cos(ang) * r, 2);
    if (!spot || Math.hypot(spot.x - p.x, spot.z - p.z) < RING_MIN * 0.8) continue;
    const kind = rng.next() < DEBUG_WALKER_SHARE ? 'walker' : 'spitter';
    run.spawnEnemy(kind, spot.x + rng.range(-0.3, 0.3), spot.z + rng.range(-0.3, 0.3));
    placed++;
  }
}
