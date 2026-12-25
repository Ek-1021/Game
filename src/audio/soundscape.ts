/**
 * The sounds that go on under the events: the night wind, fires nearby, the
 * roar and whir of a held trigger, the heartbeat of a survivor about to fall
 * and the music. Tension comes from silence: shortly before a horde or the
 * Giant the wind dies down and the zombies hold their breath.
 */
import type { Screen } from '../app/app';
import { RUN, SURGE, type WeaponId } from '../config/balance';
import { CHUNK_SIZE } from '../sim/city-layout';
import type { Run } from '../sim/run';
import type { LoopName, PlayOptions, SfxName } from './sfx';

/** Presentation tuning. Times in seconds, distances in metres. */
export const SCAPE = {
  /** Wind on each screen, as a share of its mix level. */
  wind: { menu: 0.8, playing: 1, paused: 0.45, levelup: 0.45, offer: 0.45, map: 0.45, result: 0.6 } as Readonly<Record<Screen, number>>,
  /** The hush before a horde: how long before, and what is left of the wind. */
  hushSec: 5,
  hushWind: 0.15,
  /** A fire is at half volume this far away and silent beyond `fireReach`. */
  fireHalf: 3.5,
  fireReach: 13,
  /** The flame and the barrels go on until the next shot is due and this much longer, so a held trigger never stutters. */
  holdMargin: 0.12,
  /** Health share below which the heart is heard, its pace there and at nothing left. */
  heartBelow: 0.3,
  heartSlow: 1.1,
  heartFast: 0.62,
  /** Seconds between looks for the nearest fire. */
  lookEvery: 0.25,
} as const;

/** Seconds from `time` to the next horde, or the Giant once the last horde has come. */
export function secondsToThreat(time: number): number {
  if (time >= RUN.bossTimeSec) return Infinity;
  const intoMinute = time % 60;
  const next = time - intoMinute + SURGE.atSecond + (intoMinute < SURGE.atSecond ? 0 : 60);
  return Math.min(next, RUN.bossTimeSec) - time;
}

/** True in the hush before a horde or the Giant: the crowd does not moan. */
export function hushed(run: Run): boolean {
  return run.spawning && secondsToThreat(run.time) <= SCAPE.hushSec;
}

/** Metres to the nearest burning barrel or napalm fire; Infinity when none is close. */
export function nearestFire(run: Run): number {
  const { x, z } = run.player;
  let best = Infinity;
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (const l of run.map.chunk(cx + dx, cz + dz).lights) {
        if (l.on && l.kind === 'fire') best = Math.min(best, Math.hypot(l.x - x, l.z - z));
      }
    }
  }
  for (const f of run.fires) if (f.alive) best = Math.min(best, Math.max(0, Math.hypot(f.x - x, f.z - z) - f.radius));
  return best;
}

export interface ScapePlayer {
  play(name: SfxName, opts?: PlayOptions): void;
  loop(name: LoopName, level: number, fade?: number, rate?: number): void;
}

export class Soundscape {
  private flameUntil = -Infinity;
  private spinUntil = -Infinity;
  private beatIn = 0;
  private lookIn = 0;
  private fire = 0;

  constructor(private readonly out: ScapePlayer) {}

  /** New run: nothing is held, nothing is near. */
  reset(): void {
    this.flameUntil = this.spinUntil = -Infinity;
    this.beatIn = this.lookIn = this.fire = 0;
  }

  /** A shot left `weapon` just now. */
  shot(weapon: WeaponId, run: Run): void {
    const until = run.time + run.player.stats.fireInterval + SCAPE.holdMargin;
    if (weapon === 'flamethrower') this.flameUntil = until;
    if (weapon === 'minigun') this.spinUntil = until;
  }

  /** Once a frame, `dt` real seconds after the last, on every screen. */
  update(run: Run, screen: Screen, dt: number): void {
    const { out } = this;
    const playing = screen === 'playing';
    const hush = playing && hushed(run);
    // It dies down slowly and is back at once with the horde.
    out.loop('wind', SCAPE.wind[screen] * (hush ? SCAPE.hushWind : 1), hush ? 3 : 1.5);

    this.lookIn -= dt;
    if (playing && this.lookIn <= 0) {
      this.lookIn = SCAPE.lookEvery;
      const d = nearestFire(run);
      // In steps, so that a fade is not restarted by every step taken.
      this.fire = d > SCAPE.fireReach ? 0 : Math.round(20 / (1 + (d / SCAPE.fireHalf) ** 2)) / 20;
    }
    out.loop('fire', playing ? this.fire : 0, 0.5);

    const gun = run.player.stats.weapon;
    const flame = playing && gun === 'flamethrower' && run.time < this.flameUntil;
    out.loop('flame', flame ? 1 : 0, flame ? 0.25 : 0.5, flame ? 1 : 0.8);
    const spin = playing && gun === 'minigun' && run.time < this.spinUntil;
    out.loop('spin', spin ? 1 : 0, spin ? 0.25 : 0.9, spin ? 1 : 0.35);

    const boss = run.boss?.alive === true && screen !== 'menu' && screen !== 'result';
    out.loop('musicMenu', screen === 'menu' ? 1 : 0, 2);
    out.loop('musicBoss', boss ? (playing ? 1 : 0.5) : 0, 2);

    this.heart(run, playing, dt);
  }

  private heart(run: Run, playing: boolean, dt: number): void {
    const share = run.player.hp / run.player.maxHp;
    if (!playing || run.state !== 'playing' || share <= 0 || share >= SCAPE.heartBelow) {
      if (share >= SCAPE.heartBelow) this.beatIn = 0;
      return;
    }
    this.beatIn -= dt;
    if (this.beatIn > 0) return;
    // 0 at the threshold, 1 at nothing left.
    const danger = 1 - share / SCAPE.heartBelow;
    this.beatIn = SCAPE.heartSlow + (SCAPE.heartFast - SCAPE.heartSlow) * danger;
    this.out.play('heartbeat', { volume: 0.65 + 0.35 * danger });
  }
}
