import { PASSIVES, PLAYER, SIM } from '../config/balance';
import { headingOf } from '../core/vec2';
import { pushOutOfCrate } from './crate-sim';
import type { HurtSource } from './events';
import type { Player } from './entities';
import { onHurtAtNight } from './night';
import type { InputState } from './input';
import type { Run } from './run';

/** Moves the survivor from the input and keeps them out of solid cells. */
export function updatePlayer(run: Run, dt: number, input: InputState): void {
  const p = run.player;
  p.prevX = p.x;
  p.prevZ = p.z;
  if (p.iframes > 0) p.iframes = Math.max(0, p.iframes - dt);
  regenerate(p, dt);

  let mx = input.move.x;
  let mz = input.move.z;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) {
    mx /= ml;
    mz /= ml;
  }
  const speed = p.stats.moveSpeed;
  p.x += mx * speed * dt;
  p.z += mz * speed * dt;
  // The crate first: the city has the last word, so nothing is ever pushed into a wall.
  pushOutOfCrate(run, p, PLAYER.radius);
  run.map.resolveCircle(p, PLAYER.radius);
  p.vx = (p.x - p.prevX) / dt;
  p.vz = (p.z - p.prevZ) / dt;
  const moved = Math.hypot(p.x - p.prevX, p.z - p.prevZ);
  p.animPhase += moved / SIM.playerStride;
  // By day, or aiming by hand, the body turns the way it walks; at night with auto aim the scan turns it (night.ts).
  const nightScan = run.timeOfDay === 'night' && run.aimMode === 'auto';
  if (!p.aiming && !nightScan && ml > 0.05) p.facing = headingOf(mx, mz);
}

/**
 * Regeneration (Y2): heals the survivor at the rate of their stats, never past
 * max health and never back from death, and waits after every hit first. A
 * step that ends the wait heals only for the time left after it.
 */
export function regenerate(p: Player, dt: number): void {
  let left = dt;
  if (p.regenWait > 0) {
    const waited = Math.min(p.regenWait, left);
    p.regenWait -= waited;
    left -= waited;
  }
  if (left <= 0 || p.stats.regen <= 0 || p.hp <= 0 || p.hp >= p.maxHp) return;
  p.hp = Math.min(p.maxHp, p.hp + p.stats.regen * left);
}

/**
 * Applies damage unless the player is inside the post-hit grace window.
 * Returns true if the hit landed.
 */
export function hurtPlayer(
  run: Run,
  amount: number,
  fromX: number,
  fromZ: number,
  source: HurtSource,
): boolean {
  const p = run.player;
  if (run.invulnerable || p.iframes > 0 || p.hp <= 0) return false;
  const before = p.hp;
  p.hp = Math.max(0, p.hp - amount);
  run.tally.damageTaken += before - p.hp;
  p.iframes = PLAYER.iframesSec;
  p.regenWait = PASSIVES.regenPauseSec;
  onHurtAtNight(run, fromX, fromZ);
  run.emit({ type: 'playerHurt', amount, hp: p.hp, fromX, fromZ, source });
  return true;
}
