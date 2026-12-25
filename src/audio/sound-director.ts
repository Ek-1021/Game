/**
 * Turns what happens in a run into sound: picks the effect for each event,
 * places it left or right of the survivor and fades it with distance, keeps
 * a crowd from drowning the mix (moans at most once a second, a few hits per
 * frame), and climbs the XP pitch while pickups come in quick succession.
 *
 * `SoundSystem` hooks a director, the soundscape and an AudioEngine into the App.
 */
import type { App, AppSystem, FrameContext, Screen } from '../app/app';
import type { LootKind } from '../config/balance';
import { Rng } from '../core/rng';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import type { PlayOptions, SfxName } from './sfx';
import { hushed, type ScapePlayer, Soundscape } from './soundscape';

/** Presentation tuning (not game balance). Times in seconds, distances in metres. */
export const SOUND = {
  /** Shortest time between two zombie moans. */
  moanCooldown: 1,
  /** Pitch spread of moans; the recordings differ among themselves already. */
  moanSpread: 0.12,
  /** A horde answers from three sides: how far off each voice stands (m) and when it comes in (s). */
  hordeAt: 9,
  hordeDelays: [0, 0.22, 0.5],
  /** XP pickups closer together than this keep climbing in pitch. */
  xpChainGap: 0.4,
  /** Semitones per pickup and the highest step of the climb. */
  xpStep: 1,
  xpMaxSteps: 15,
  /** Copies of one sound a single batch of events may start. */
  maxPerFrame: 3,
  /** Distance at which a positional sound is at half volume. */
  halfVolumeAt: 12,
  /** Quietest a positional sound gets. */
  minVolume: 0.08,
  /** Sideways distance that pans a sound fully (clamped to ±maxPan). */
  panWidth: 14,
  maxPan: 0.8,
  /** Ambient moans: zombies within this radius count, chance per second at most this. */
  ambientRadius: 14,
  ambientMaxChance: 0.65,
  /** Zombies near the survivor for the highest ambient chance. */
  ambientCrowd: 25,
  /** A Tank's footstep is the Giant's, this much higher and quieter. */
  tankStepPitch: 1.35,
  tankStepVolume: 0.55,
  /**
   * The left pistol of the dual pistols (X7) shoots and reloads this much
   * higher, so two shots in the same instant read as two guns, not one louder.
   */
  offhandPitch: 1.05,
  /** A rocket's burst is the Exploder's blast deeper; an Explosive Bullet's is higher and softer (beta 1.2). */
  rocketBlastPitch: 0.8,
  explosiveBlastPitch: 1.45,
  explosiveBlastVolume: 0.45,
  /**
   * The powder keg's chain. Each pop is turned down by how many others are
   * still in the ear (they fade from it with `powderFade`), so that a chain of
   * any density stays about as loud as `1 / powderFade` pops a second; closer
   * together than `powderGap` they are one sound anyway.
   */
  powderFade: 0.3,
  powderGap: 0.035,
  /** The chime of each loot, in semitones from the one as written: what heals is low and round, what drives is high. */
  lootPitch: { heal: -5, damage: -3, attackSpeed: 2, xpGain: 4 },
  /** The gun race's bell goes up a tone with every gun won (semitones). */
  raceStep: 2,
  /** A gun taken from a crate also changes guns (`equip`); its own sound comes after that (s). */
  lootGunDelay: 0.3,
} as const;

/** Anything that plays named sounds (the AudioEngine, or a test recorder). */
export interface SfxPlayer {
  play(name: SfxName, opts?: PlayOptions): void;
}

export class SoundDirector {
  private lx = 0;
  private lz = 0;
  private lastMoan = -Infinity;
  private lastXp = -Infinity;
  private xpSteps = 0;
  /** Powder pops still in the ear, counted at `lastPowder`, when the last one was played. */
  private powderLoad = 0;
  private lastPowder = -Infinity;
  private readonly batch = new Map<SfxName, number>();
  private readonly rng: Rng;

  constructor(
    private readonly out: SfxPlayer,
    seed = 0x50d,
  ) {
    this.rng = new Rng(seed);
  }

  /** Where the survivor (the listener) stands. */
  setListener(x: number, z: number): void {
    this.lx = x;
    this.lz = z;
  }

  /** New run: forget cooldowns and the XP climb. */
  reset(): void {
    this.lastMoan = -Infinity;
    this.lastXp = -Infinity;
    this.xpSteps = 0;
    this.powderLoad = 0;
    this.lastPowder = -Infinity;
  }

  /** Plays the sounds for one batch of events at time `now` (s); in the `hush` before a horde nobody moans. */
  handle(events: readonly RunEvent[], now: number, hush = false): void {
    this.batch.clear();
    for (const ev of events) if (!(hush && ev.type === 'walkerWindup')) this.event(ev, now);
  }

  /** Occasional moan from the crowd around the survivor, `dt` seconds after the last call. */
  ambient(nearby: number, dt: number, now: number, fromX: number, fromZ: number): void {
    if (nearby <= 0 || dt <= 0) return;
    const chance = SOUND.ambientMaxChance * Math.min(1, nearby / SOUND.ambientCrowd) * dt;
    if (this.rng.next() < chance) this.moan(now, fromX, fromZ);
  }

  private event(ev: RunEvent, now: number): void {
    switch (ev.type) {
      case 'shot': {
        const hand = ev.hand === 'left' ? SOUND.offhandPitch : 1;
        // Each gun its own shot: the Glock, the M4A1, the shotgun's boom and pump (beta 1.0).
        this.emit(ev.weapon, { pitch: hand * this.vary(0.04) });
        break;
      }
      case 'weaponChange':
      case 'attachmentGained':
        this.emit('equip', { pitch: this.vary(0.03) });
        break;
      case 'raceGun':
        // The first gun is there from the start: the second is the first one won.
        this.emit('raceGun', { pitch: 2 ** (((ev.step - 2) * SOUND.raceStep) / 12) });
        break;
      case 'reloadStart':
        // A magazine drops out; a gun loaded shell by shell has no magazine: its shells make the sound;
        // the flamethrower's tank is filled, with its own sound at the end (beta 1.2).
        if (ev.weapon !== 'shotgun' && ev.weapon !== 'flamethrower') this.emit('reloadOut', { pitch: this.vary(0.03) });
        break;
      case 'shellLoaded':
        this.emit('shellIn', { pitch: this.vary(0.05) });
        break;
      case 'reloadEnd':
        // A fresh magazine seated; for the shotgun, the pump racked to chamber a shell.
        this.emit(ev.weapon === 'shotgun' ? 'pump' : ev.weapon === 'flamethrower' ? 'refuel' : 'reloadIn', { pitch: this.vary(0.03) });
        break;
      case 'offhandReloadStart':
        this.emit('reloadOut', { pitch: SOUND.offhandPitch * this.vary(0.03) });
        break;
      case 'offhandReloadEnd':
        this.emit('reloadIn', { pitch: SOUND.offhandPitch * this.vary(0.03) });
        break;
      case 'bulletHit':
        if (ev.enemyId === null) this.emit('ricochet', this.at(ev.x, ev.z, this.vary(0.12)));
        else {
          this.emit('hit', this.at(ev.x, ev.z, this.vary(0.1)));
          // A critical hit (beta 1.1, A3) rings a tick over it.
          if (ev.crit) this.emit('crit', this.at(ev.x, ev.z, this.vary(0.05)));
        }
        break;
      case 'enemyDied':
        this.emit('death', this.at(ev.x, ev.z, ev.kind === 'boss' ? 0.55 : this.vary(0.15)));
        break;
      case 'walkerWindup':
        this.moan(now, this.lx, this.lz);
        break;
      case 'spitCharge':
        this.emit('spitCharge', { pitch: this.vary(0.08) });
        break;
      case 'spitFired':
        this.emit('spitFire', this.at(ev.x, ev.z, this.vary(0.08)));
        break;
      case 'spitLanded':
        this.emit('acidSizzle', this.at(ev.x, ev.z, this.vary(0.1)));
        break;
      case 'playerHurt':
        this.emit('hurt', { pitch: ev.source === 'boss' ? 0.8 : this.vary(0.06) });
        break;
      case 'playerDodged':
        this.emit('dodge', { pitch: this.vary(0.08) });
        break;
      case 'revived':
        this.emit('revive', {});
        break;
      case 'xpCollected': {
        const steps = now - this.lastXp < SOUND.xpChainGap ? Math.min(SOUND.xpMaxSteps, this.xpSteps + 1) : 0;
        this.xpSteps = steps;
        this.lastXp = now;
        // A crit orb rings a fifth above a plain one.
        this.emit('xp', { pitch: 2 ** ((steps * SOUND.xpStep) / 12) * (ev.crit ? 1.5 : 1) });
        break;
      }
      case 'levelUp':
        this.emit('levelUp', {});
        break;
      case 'bossSpawned':
        this.emit('bossRoar', this.at(ev.x, ev.z, 1, true));
        break;
      case 'bossWindup':
        this.emit('bossRoar', { volume: 0.6, pitch: 1.15 });
        break;
      case 'bossStep':
        this.emit('bossStep', this.at(ev.x, ev.z, this.vary(0.06), true));
        break;
      case 'runnerPounce':
        this.emit('runnerShriek', this.at(ev.x, ev.z, this.vary(0.12)));
        break;
      case 'tankWindup':
        this.emit('tankGrowl', this.at(ev.x, ev.z, this.vary(0.06), true));
        break;
      case 'tankSlam':
        this.emit('tankSlam', this.at(ev.x, ev.z, this.vary(0.05), true));
        break;
      case 'tankStep': {
        // the Giant's footfall, lighter and higher
        const step = this.at(ev.x, ev.z, SOUND.tankStepPitch * this.vary(0.06), true);
        this.emit('bossStep', { ...step, volume: (step.volume ?? 1) * SOUND.tankStepVolume });
        break;
      }
      case 'explosion':
        this.emit('explosion', this.at(ev.x, ev.z, this.vary(0.08), true));
        break;
      case 'blast': {
        if (ev.source === 'powder') {
          this.powder(ev.x, ev.z, now);
          break;
        }
        // A rocket's burst booms deeper than an Exploder's; an Explosive Bullet's pops higher and softer (beta 1.2).
        const opts = this.at(ev.x, ev.z, (ev.source === 'rocket' ? SOUND.rocketBlastPitch : SOUND.explosiveBlastPitch) * this.vary(0.08), true);
        if (ev.source !== 'rocket') opts.volume = (opts.volume ?? 1) * SOUND.explosiveBlastVolume;
        this.emit('explosion', opts);
        break;
      }
      case 'fireStarted':
        this.emit('ignite', this.at(ev.x, ev.z, this.vary(0.08), true));
        break;
      case 'surge':
        this.horde(now);
        break;
      case 'crateDropped':
        this.emit('radio', {});
        break;
      case 'crateHit':
        this.emit('woodHit', this.at(ev.x, ev.z, this.vary(0.1)));
        if (ev.crit) this.emit('crit', this.at(ev.x, ev.z, this.vary(0.05)));
        break;
      case 'crateBroken':
        this.emit('woodBreak', this.at(ev.x, ev.z, this.vary(0.05)));
        break;
      case 'lootCollected':
        this.loot(ev.kind);
        break;
      case 'boostEnded':
        if (ev.kind === 'freeze') this.emit('thaw', { pitch: this.vary(0.04) });
        break;
      case 'victory':
        this.emit('victory', {});
        break;
      case 'defeat':
        this.emit('defeat', {});
        break;
      default:
        break;
    }
  }

  private moan(now: number, x: number, z: number): void {
    if (now - this.lastMoan < SOUND.moanCooldown) return;
    this.lastMoan = now;
    // The cooldown already limits moans; the per-batch cap would also block
    // ambient moans, which come between event batches.
    this.out.play('moan', this.at(x, z, this.vary(SOUND.moanSpread)));
  }

  /** What was in the crate is heard: each big find has a sound of its own, the rest a chime at its own height. */
  private loot(kind: LootKind): void {
    switch (kind) {
      case 'freeze':
        this.emit('freeze', { pitch: this.vary(0.03) });
        break;
      case 'magnet':
        this.emit('magnet', { pitch: this.vary(0.03) });
        break;
      case 'levelUp':
        this.emit('lootRank', { pitch: this.vary(0.03) });
        break;
      case 'gun':
        this.emit('lootGun', { pitch: this.vary(0.03), delay: SOUND.lootGunDelay });
        break;
      default:
        this.emit('loot', { pitch: 2 ** (SOUND.lootPitch[kind] / 12) * this.vary(0.01) });
    }
  }

  /** One burst of a powder keg chain, at (x, z). */
  private powder(x: number, z: number, now: number): void {
    const since = now - this.lastPowder;
    if (since >= 0 && since < SOUND.powderGap) return;
    this.powderLoad = this.powderLoad * Math.exp(-Math.max(0, since) / SOUND.powderFade) + 1;
    this.lastPowder = now;
    const opts = this.at(x, z, this.vary(0.14), true);
    // Loudness adds up by power: dividing it by the load keeps the sum level.
    opts.volume = (opts.volume ?? 1) / Math.sqrt(this.powderLoad);
    this.emit('powder', opts);
  }

  /** A horde has come: moans from the left, the right and ahead, one after another. */
  private horde(now: number): void {
    this.lastMoan = now;
    for (const [i, delay] of SOUND.hordeDelays.entries()) {
      const side = [-1, 1, 0][i] ?? 0;
      const at = this.at(this.lx + side * SOUND.hordeAt, this.lz - (side === 0 ? SOUND.hordeAt : 0), this.vary(SOUND.moanSpread), true);
      this.out.play('moan', { ...at, delay });
    }
  }

  /** Pan and distance fade for a sound at (x, z); `loud` sounds (boss) keep more volume far away. */
  private at(x: number, z: number, pitch: number, loud = false): PlayOptions {
    const dx = x - this.lx;
    const d = Math.hypot(dx, z - this.lz);
    const half = SOUND.halfVolumeAt * (loud ? 2 : 1);
    const volume = Math.max(SOUND.minVolume, 1 / (1 + (d / half) ** 2));
    // The camera looks north (yaw 0): screen right is +x.
    const pan = Math.max(-SOUND.maxPan, Math.min(SOUND.maxPan, dx / SOUND.panWidth));
    return { volume, pan, pitch };
  }

  /** Random pitch 1 ± spread, so repeats never sound machine-gunned. */
  private vary(spread: number): number {
    return 1 + (this.rng.next() * 2 - 1) * spread;
  }

  private emit(name: SfxName, opts: PlayOptions): void {
    const n = this.batch.get(name) ?? 0;
    if (n >= SOUND.maxPerFrame) return;
    this.batch.set(name, n + 1);
    this.out.play(name, opts);
  }
}

/**
 * App hook: unlocks audio on the first gesture, follows the volume and mute
 * settings, quiets the page when hidden and voices every run event.
 */
export class SoundSystem implements AppSystem {
  readonly director: SoundDirector;
  private run: Run | null = null;
  private lastTime = 0;
  readonly scape: Soundscape;

  constructor(readonly engine: ScapePlayer) {
    this.director = new SoundDirector(engine);
    this.scape = new Soundscape(engine);
  }

  onRunStart(run: Run, _app?: App): void {
    this.run = run;
    this.lastTime = run.time;
    this.director.reset();
    this.scape.reset();
  }

  onEvents(events: readonly RunEvent[], ctx: FrameContext): void {
    if (ctx.run !== this.run) this.onRunStart(ctx.run);
    const p = ctx.run.player;
    this.director.setListener(p.x, p.z);
    this.director.handle(events, ctx.run.time, hushed(ctx.run));
    for (const ev of events) if (ev.type === 'shot') this.scape.shot(ev.weapon, ctx.run);
  }

  frame(ctx: FrameContext): void {
    const run = ctx.run;
    if (run !== this.run) this.onRunStart(run);
    const dt = Math.max(0, Math.min(0.25, run.time - this.lastTime));
    this.lastTime = run.time;
    this.scape.update(run, ctx.screen, ctx.dt);
    // Nobody moans in the ice.
    if (dt <= 0 || ctx.screen !== 'playing' || hushed(run) || run.boosts.freeze > 0) return;
    const p = run.player;
    const r2 = SOUND.ambientRadius ** 2;
    let near = 0;
    let fx = p.x;
    let fz = p.z;
    for (const e of run.enemies) {
      if (!e.alive) continue;
      if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 < r2) {
        near++;
        // The moan comes from one of them (the last counted).
        fx = e.x;
        fz = e.z;
      }
    }
    this.director.ambient(near, dt, run.time, fx, fz);
  }

  onScreen(screen: Screen): void {
    if (screen === 'menu') this.director.reset();
  }
}
