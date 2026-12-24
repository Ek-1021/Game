/**
 * Developer helpers reachable only with ?debug in the URL: a test crowd,
 * teleporting, and keyboard shortcuts (G +XP, B boss, T +60 s, K kill all,
 * I invulnerable, C collision outlines, P supply crate). The FPS readout lives in the interface (src/ui/fps-view.ts).
 * All but the outlines mark the run (Run.assisted): it earns no achievements.
 */
import { Rng } from '../core/rng';
import { CRATE } from '../config/balance';
import { CRATE_RADIUS } from '../sim/crate-sim';
import type { Crate } from '../sim/entities';
import { xpToNext } from '../sim/leveling';
import type { Run } from '../sim/run';
import type { Screen } from './app';

/** Share of walkers in a debug crowd (the rest are spitters). */
const DEBUG_WALKER_SHARE = 0.8;
const RING_MIN = 2.5;
const RING_MAX = 10;

/** Places `n` zombies on walkable ground around the survivor (stress tests, screenshots). */
export function spawnDebugCrowd(run: Run, n: number, seed = 7): void {
  run.assisted = true;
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

/** Moves the survivor to the open ground nearest (x, z) (screenshots of a given spot). */
export function teleportDebug(run: Run, x: number, z: number): void {
  run.assisted = true;
  const spot = run.map.findWalkableNear(x, z, 12) ?? { x, z };
  const p = run.player;
  p.x = p.prevX = spot.x;
  p.z = p.prevZ = spot.z;
}

/** Parses the `?at=x,z` debug parameter. */
export function parseAt(value: string | null): { x: number; z: number } | null {
  if (!value) return null;
  const parts = value.split(',');
  if (parts.length !== 2) return null;
  const [x, z] = parts.map(Number);
  if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z };
}

/** Distance from the survivor a debug crate drops at (m). */
export const DEBUG_CRATE_DIST = 4;
/** Directions tried around the survivor for a debug crate. */
const DEBUG_CRATE_TRIES = 16;

/**
 * Drops a supply crate on open ground about DEBUG_CRATE_DIST from the
 * survivor (screenshots, e2e). Replaces a standing crate. Null when no spot
 * around the survivor is free.
 */
export function placeDebugCrate(run: Run): Crate | null {
  run.assisted = true;
  const p = run.player;
  for (let i = 0; i < DEBUG_CRATE_TRIES; i++) {
    const a = (i / DEBUG_CRATE_TRIES) * Math.PI * 2;
    const spot = run.map.findWalkableNear(p.x + Math.sin(a) * DEBUG_CRATE_DIST, p.z + Math.cos(a) * DEBUG_CRATE_DIST, 2);
    if (!spot) continue;
    const d = Math.hypot(spot.x - p.x, spot.z - p.z);
    if (Math.abs(d - DEBUG_CRATE_DIST) > 1.2) continue;
    if (run.map.blockedAt(spot.x, spot.z, CRATE_RADIUS + CRATE.clearance)) continue;
    return run.placeCrate(spot.x, spot.z, 0);
  }
  return null;
}

/** Seconds one press of T moves the clock forward. */
export const DEBUG_SKIP_SEC = 60;

export interface DebugTarget {
  readonly screen: Screen;
  readonly run: Run;
  /** Shows or hides the collision outlines (src/render/debug-colliders.ts). */
  readonly toggleColliders?: () => void;
}

/**
 * Runs the debug action bound to a key code. Works only while playing, so a
 * stray key on a menu or under the cards changes nothing. Returns true when
 * the key was a debug key and acted.
 */
export function debugKey(code: string, t: DebugTarget): boolean {
  if (t.screen !== 'playing') return false;
  const run = t.run;
  switch (code) {
    case 'KeyG': {
      const xp = run.player.xp;
      run.debugGrantXp(xpToNext(xp.level) - xp.xp);
      return true;
    }
    case 'KeyB':
      run.debugSpawnBoss();
      return true;
    case 'KeyT':
      run.debugSkipTo(run.time + DEBUG_SKIP_SEC);
      return true;
    case 'KeyK':
      run.debugKillAll();
      return true;
    case 'KeyI':
      run.invulnerable = !run.invulnerable;
      run.assisted = true;
      return true;
    case 'KeyP':
      return placeDebugCrate(run) !== null;
    case 'KeyC':
      if (!t.toggleColliders) return false;
      t.toggleColliders();
      return true;
    default:
      return false;
  }
}

/** Listens for debug keys; held repeats and Ctrl/Cmd/Alt chords are left alone. Returns an unbind function. */
export function bindDebugKeys(events: EventTarget, target: () => DebugTarget): () => void {
  const onKey = (ev: Event) => {
    const e = ev as KeyboardEvent;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    debugKey(e.code, target());
  };
  events.addEventListener('keydown', onKey);
  return () => events.removeEventListener('keydown', onKey);
}
