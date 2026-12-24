/**
 * A simple test player for balance runs: it runs where the way is clearest
 * (between zombies rather than into them, so a closing ring is left through a
 * gap), dodges incoming spit, picks up XP when that is safe, and lets the
 * pistol aim by itself (auto aim). It is deliberately plain, a stand-in for
 * a careful beginner, not a strong player.
 */
import type { UpgradeId } from '../../src/config/balance';
import { emptyInput, type InputState } from '../../src/sim/input';
import type { Run, RunOptions } from '../../src/sim/run';

const DIRS = 16;
/** How far ahead a direction is judged (m). */
const LOOK = 1.6;
/** Half the width of the corridor the survivor needs (body radius plus a margin, m). */
const BODY = 0.5;
/** A way that ends sooner than this is a dead end (m). */
const DEAD_END = 3;
/** Frames a chosen direction is held before deciding again (~0.1 s). */
const HOLD_FRAMES = 6;
/** Zombies closer than this matter to the choice (m). */
const THREAT_RADIUS = 13;
/** Length of the path whose clearance is judged (m). */
const PATH = 7;
/** Clearance beyond this is as good as open ground (m). */
const CLEAR_ENOUGH = 3;
/** Spit passing closer than this to a spot counts as a hit (m). */
const SPIT_MARGIN = 1.3;
const ORB_RADIUS = 7;
const UPGRADE_ORDER: readonly UpgradeId[] = ['rifle', 'pistol', 'damage', 'attackSpeed', 'move', 'hp'];

export class KitingBot {
  private lastX = 0;
  private lastZ = 1;
  private prevX = Number.NaN;
  private prevZ = 0;
  /** A direction that just failed to move the survivor, avoided for a moment. */
  private stuckX = 0;
  private stuckZ = 0;
  private stuckFor = 0;
  /** Frames left before the next decision: a held direction, like a thumb on a stick. */
  private hold = 0;

  input(run: Run): InputState {
    const p = run.player;
    if (this.hold > 0 && this.stuckFor === 0) {
      this.hold--;
      const held = emptyInput();
      held.move.x = this.lastX;
      held.move.z = this.lastZ;
      this.prevX = p.x;
      this.prevZ = p.z;
      return held;
    }
    this.hold = HOLD_FRAMES;
    if (Math.hypot(p.x - this.prevX, p.z - this.prevZ) < 0.01 && (this.lastX !== 0 || this.lastZ !== 0)) {
      this.stuckX = this.lastX;
      this.stuckZ = this.lastZ;
      this.stuckFor = 30;
    }
    this.prevX = p.x;
    this.prevZ = p.z;
    if (this.stuckFor > 0) this.stuckFor--;
    let best = -Infinity;
    let bx = 0;
    let bz = 0;
    for (let i = 0; i < DIRS; i++) {
      const a = (i / DIRS) * Math.PI * 2;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      // How far the body can run this way before a wall; too short is no way at all.
      const free = freeRun(run, dx, dz);
      if (free < LOOK) continue;
      const cx = p.x + dx * LOOK;
      const cz = p.z + dz * LOOK;
      let score = (1.2 * free) / PATH - (free < DEAD_END ? 1 : 0);
      if (this.stuckFor > 0 && dx * this.stuckX + dz * this.stuckZ > 0.9) score -= 3;
      // Clearance: how close the path ahead passes to any zombie.
      let clearance = CLEAR_ENOUGH;
      for (const e of run.enemies) {
        if (!e.alive) continue;
        const ex = e.x - p.x;
        const ez = e.z - p.z;
        const d0 = Math.hypot(ex, ez);
        if (d0 > THREAT_RADIUS) continue;
        const d = Math.hypot(e.x - cx, e.z - cz);
        const w = e.kind === 'boss' ? 6 : 1;
        score -= (0.5 * w) / (d * d + 0.3);
        const t = Math.max(0, Math.min(free, ex * dx + ez * dz));
        const perp = Math.hypot(ex - dx * t, ez - dz * t) - e.radius - (w > 1 ? 1.2 : 0);
        if (perp < clearance) clearance = perp;
      }
      score += clearance;
      for (const s of run.spits) {
        if (!s.alive) continue;
        // Closest approach of the spot to the rest of the spit's flight.
        const rest = Math.max(0, s.maxDist - s.traveled);
        const t = Math.max(0, Math.min(rest, (cx - s.x) * s.dirX + (cz - s.z) * s.dirZ));
        const gap = Math.hypot(s.x + s.dirX * t - cx, s.z + s.dirZ * t - cz);
        if (gap < SPIT_MARGIN) score -= 4 * (SPIT_MARGIN - gap);
      }
      for (const o of run.orbs) {
        if (!o.alive) continue;
        const d = Math.hypot(o.x - cx, o.z - cz);
        if (d < ORB_RADIUS) score += 0.08 / (d + 0.5);
      }
      // A little inertia so it does not jitter between two equal choices.
      score += 0.15 * (dx * this.lastX + dz * this.lastZ);
      if (score > best) {
        best = score;
        bx = dx;
        bz = dz;
      }
    }
    const input = emptyInput();
    input.move.x = bx;
    input.move.z = bz;
    if (bx !== 0 || bz !== 0) {
      this.lastX = bx;
      this.lastZ = bz;
    }
    return input;
  }

  /** Card choice: heal when hurt, then the rifle, otherwise the first available upgrade in a fixed order. */
  choose(run: Run): number {
    const p = run.player;
    const heal = run.choices.findIndex((c) => c.kind === 'heal');
    if (heal >= 0 && p.hp < p.maxHp * 0.5) return heal;
    const weapon = run.choices.findIndex((c) => c.kind === 'weapon');
    if (weapon >= 0) return weapon;
    for (const id of UPGRADE_ORDER) {
      const i = run.choices.findIndex((c) => c.kind === 'upgrade' && c.id === id);
      if (i >= 0) return i;
    }
    return 0;
  }
}

/**
 * Distance the survivor's body can run along (dx, dz) before a wall, up to PATH.
 * It judges by the shapes the body really collides with, as a person sees the
 * street, not by the coarse 1 m grid the zombies route on.
 */
function freeRun(run: Run, dx: number, dz: number): number {
  const p = run.player;
  const map = run.map;
  const step = 0.4;
  let free = 0;
  for (let t = step; t <= PATH + 1e-6; t += step) {
    if (map.blockedAt(p.x + dx * t, p.z + dz * t, BODY)) break;
    free = t;
  }
  return free;
}

export interface BotResult {
  seed: number;
  /** Seconds survived (600+ for a run that reached the boss). */
  time: number;
  outcome: 'victory' | 'defeat' | 'alive';
  level: number;
  kills: number;
}

/** Plays one run with the bot for at most `maxSec` seconds of game time, with the map's options or a challenge if given. */
export function playWithBot(
  seed: number,
  maxSec: number,
  RunCtor: typeof Run,
  options: Pick<RunOptions, 'difficulty' | 'timeOfDay' | 'challenge' | 'crateSettings'> = {},
): BotResult {
  const run = new RunCtor({ seed, aimMode: 'auto', ...options });
  const bot = new KitingBot();
  const dt = 1 / 60;
  while (run.time < maxSec) {
    if (run.state === 'levelup') {
      run.choose(bot.choose(run));
      continue;
    }
    // A crate's gun for a full slot: it keeps what it has raised.
    if (run.state === 'offer') {
      run.answerOffer(false);
      continue;
    }
    if (run.state !== 'playing') break;
    run.step(dt, bot.input(run));
    run.drainEvents();
  }
  const outcome = run.state === 'victory' || run.state === 'defeat' ? run.state : 'alive';
  return { seed, time: run.time, outcome, level: run.player.xp.level, kills: run.kills };
}
