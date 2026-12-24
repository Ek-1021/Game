import { DODGE, PASSIVES, PLAYER, REVIVE, SIM } from '../config/balance';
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
  if (p.reviveShield > 0) p.reviveShield = Math.max(0, p.reviveShield - dt);
  regenerate(p, dt);

  let mx = input.move.x;
  let mz = input.move.z;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) {
    mx /= ml;
    mz /= ml;
  }
  if (ml > 0) run.lastStepAt = run.time;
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
 * The blood debt challenge: health runs out by itself, a little faster each
 * minute, until there is none (or the Revive steps in). It is no blow: nothing
 * dodges it and it starts no grace window. God mode and the Revive's shield hold.
 */
export function payDebt(run: Run, dt: number): void {
  const debt = run.rules.debt;
  const p = run.player;
  if (!debt || run.invulnerable || p.reviveShield > 0 || p.hp <= 0) return;
  p.hp = Math.max(0, p.hp - (debt.perSec + debt.perSecPerMin * run.minutes()) * dt);
  if (p.hp <= 0 && p.attachments.revive && !p.reviveUsed) revive(run);
}

/** True when a blow from this source can be dodged (A2): not the Tank's slam nor a blast. */
export function canDodge(source: HurtSource): boolean {
  return !DODGE.unavoidable.includes(source);
}

/**
 * Applies damage unless the player is inside the post-hit grace window. Returns
 * true if the hit landed (see strikePlayer).
 */
export function hurtPlayer(run: Run, amount: number, fromX: number, fromZ: number, source: HurtSource): boolean {
  return strikePlayer(run, amount, fromX, fromZ, source) === 'hit';
}

/** How a blow at the survivor ended: it landed, they dodged it, or nothing could hurt them then. */
export type StrikeResult = 'hit' | 'dodged' | 'blocked';

/**
 * A blow at the survivor. Nothing happens inside the post-hit grace window, the
 * Revive's shield (A5) or god mode ('blocked'). A blow that can be dodged rolls
 * the survivor's dodge chance first (A2), on the run's own dodge stream: dodged,
 * it deals nothing and starts no grace window, so the next blow rolls again. A
 * blow that takes the last health with an unused Revive taken brings the
 * survivor back instead.
 */
export function strikePlayer(
  run: Run,
  amount: number,
  fromX: number,
  fromZ: number,
  source: HurtSource,
): StrikeResult {
  const p = run.player;
  if (run.invulnerable || p.iframes > 0 || p.reviveShield > 0 || p.hp <= 0) return 'blocked';
  if (canDodge(source) && p.stats.dodge > 0 && run.dodgeRng.next() < p.stats.dodge) {
    run.tally.dodges++;
    run.emit({ type: 'playerDodged', fromX, fromZ, source });
    return 'dodged';
  }
  // In the glass cannon challenge any blow is the last.
  if (run.rules.oneHit) amount = Math.max(amount, p.hp);
  const before = p.hp;
  p.hp = Math.max(0, p.hp - amount);
  run.tally.damageTaken += before - p.hp;
  p.iframes = PLAYER.iframesSec;
  p.regenWait = PASSIVES.regenPauseSec;
  onHurtAtNight(run, fromX, fromZ);
  run.emit({ type: 'playerHurt', amount, hp: p.hp, fromX, fromZ, source });
  if (p.hp <= 0 && p.attachments.revive && !p.reviveUsed) revive(run);
  return 'hit';
}

/**
 * The Revive (A5): back to REVIVE.hp (never above max health) and untouchable
 * for REVIVE.shieldSec, once a run. Eren: "Canı sıfıra inip öldüğünde 50 can
 * yenileyip birkaç saniyeliğine ölümsüz oluyor. Sonra tekrardan her şey normale dönüyor."
 */
function revive(run: Run): void {
  const p = run.player;
  p.reviveUsed = true;
  p.hp = Math.min(REVIVE.hp, p.maxHp);
  p.reviveShield = REVIVE.shieldSec;
  run.emit({ type: 'revived', hp: p.hp, sec: REVIVE.shieldSec });
}
