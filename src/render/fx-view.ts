/**
 * Every short-lived effect of a run, driven by the simulation's events and
 * state: muzzle flash and tracers, sparks and dark green blood, stains and
 * acid puddles, XP gems, spit in flight, lamp and fire light, camera shake
 * and the damage vignette. Effects run on the simulation clock, so they
 * freeze while the game is paused.
 */
import { PointLight, type Scene } from 'three';
import type { App, AppSystem, FrameContext } from '../app/app';
import { ENEMIES, type LootKind, ORBS } from '../config/balance';
import { PAL } from '../config/palette';
import { Rng } from '../core/rng';
import { CHUNK_SIZE, type ChunkLayout } from '../sim/city-layout';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { groundHeightAt } from './art/ground';
import { LAMP_HEADS } from './art/props';
import { PROP_AO } from './city-chunk';
import { LOOT_SIGNATURE } from './art/models/crate';
import { CrateView } from './fx/crates';
import { DamageVignette } from './fx/damage';
import { Decals } from './fx/decals';
import { FX } from './fx/fx-config';
import { MuzzleFlash } from './fx/muzzle';
import { OrbView } from './fx/orbs';
import { ParticleSystem } from './fx/particles';
import { SpitView } from './fx/spit';
import { type LitSpot, StreetLights } from './fx/streetlights';
import { Tracers } from './fx/tracers';
import type { QualityProfile } from './quality';

export interface FxViewOptions {
  /** Receives the damage vignette strength (0..FX.vignette.max) whenever it changes. */
  onVignette?: (value: number) => void;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Spits in flight drawn at once (each spitter has one out at most, ~1 s of flight in 3). */
const MAX_SPITS = 96;
const MAX_ACID = 24;

const spotCache = new WeakMap<ChunkLayout, LitSpot[]>();

/** The chunk's burning lights: lamps at their head height (matched to the lamp prop), fires at flame height. */
export function litSpotsOf(layout: ChunkLayout): LitSpot[] {
  const cached = spotCache.get(layout);
  if (cached) return cached;
  const out: LitSpot[] = [];
  for (const l of layout.lights) {
    if (!l.on) continue;
    if (l.kind === 'fire') {
      out.push({ x: l.x, z: l.z, y: FX.lamps.fire.height, kind: 'fire' });
      continue;
    }
    let y = LAMP_HEADS[0]!.y;
    for (const p of layout.props) {
      if (p.type !== 'streetlight') continue;
      const head = LAMP_HEADS[((p.variant % LAMP_HEADS.length) + LAMP_HEADS.length) % LAMP_HEADS.length]!;
      const hx = p.x + Math.sin(p.rot) * head.z;
      const hz = p.z + Math.cos(p.rot) * head.z;
      if (Math.abs(l.x - hx) < PROP_AO.lampMatch && Math.abs(l.z - hz) < PROP_AO.lampMatch) {
        y = head.y;
        break;
      }
    }
    out.push({ x: l.x, z: l.z, y, kind: 'street' });
  }
  spotCache.set(layout, out);
  return out;
}

export class FxView implements AppSystem {
  readonly tracers: Tracers;
  readonly muzzle: MuzzleFlash;
  readonly orbs: OrbView;
  readonly spit: SpitView;
  /** Additive glints: sparks, acid, XP. */
  readonly glow: ParticleSystem;
  /** Lit solid bits: blood droplets, grit. */
  readonly solid: ParticleSystem;
  readonly blood: Decals;
  readonly acid: Decals;
  /** Cracks a Tank's slam leaves in the street (X5). */
  readonly cracks: Decals;
  /** Faint rings where a Tank's fists are about to land. */
  readonly warnings: Decals;
  /** The flash of an Exploder's blast (X6). */
  readonly blastLight: PointLight;
  readonly lights: StreetLights;
  readonly vignette = new DamageVignette();
  readonly crates = new CrateView();

  private run: Run | null = null;
  private lastSimTime = 0;
  private lastVignette = -1;
  private readonly rng = new Rng(0xf00d);
  private readonly spots: LitSpot[] = [];
  /** Warning ring slot of each Tank whose fists are up. */
  private readonly warningOf = new Map<number, number>();
  private blastAge = Infinity;
  /** Motes owed to the Revive's aura (A5), carried from frame to frame so the rate holds at any frame rate. */
  private auraDue = 0;
  private readonly fxRng = new Rng(0x5eed);

  constructor(
    scene: Scene,
    quality: QualityProfile,
    private readonly opts: FxViewOptions = {},
  ) {
    this.tracers = new Tracers(FX.tracer.max);
    this.muzzle = new MuzzleFlash();
    this.orbs = new OrbView(ORBS.maxCount);
    this.glow = new ParticleSystem(FX.particles.glow, 'additive', new Rng(0x9107));
    this.solid = new ParticleSystem(FX.particles.solid, 'normal', new Rng(0x5011d));
    this.spit = new SpitView(MAX_SPITS, this.glow);
    this.blood = new Decals(FX.decals.max, 'normal', new Rng(0xb100d));
    this.acid = new Decals(MAX_ACID, 'additive', new Rng(0xac1d));
    this.cracks = new Decals(FX.decals.cracks, 'normal', new Rng(0xc7ac), 'crack');
    this.warnings = new Decals(FX.decals.warnings, 'additive', new Rng(0x3a7), 'ring');
    const BL = FX.blast.light;
    this.blastLight = new PointLight(PAL.blastFire, 0, BL.distance, BL.decay);
    this.blastLight.name = 'blastLight';
    this.lights = new StreetLights(scene, quality);
    scene.add(
      this.blood.mesh,
      this.acid.mesh,
      this.cracks.mesh,
      this.warnings.mesh,
      this.blastLight,
      this.orbs.glows,
      this.orbs.gems,
      this.spit.shadows,
      this.spit.globs,
      this.solid.mesh,
      this.tracers.mesh,
      this.glow.mesh,
      this.muzzle.flash,
      this.muzzle.light,
      this.crates.group,
    );
    this.onQuality(quality);
  }

  onRunStart(run: Run, _app?: App): void {
    this.run = run;
    this.lastSimTime = run.time;
    this.glow.clear();
    this.solid.clear();
    this.blood.clear();
    this.acid.clear();
    this.cracks.clear();
    this.warnings.clear();
    this.warningOf.clear();
    this.blastAge = Infinity;
    this.blastLight.intensity = 0;
    this.vignette.reset();
    this.muzzle.reset();
    this.crates.reset();
  }

  onQuality(profile: QualityProfile): void {
    this.glow.scale = profile.particleScale;
    this.solid.scale = profile.particleScale;
    this.lights.setQuality(profile);
  }

  onEvents(events: readonly RunEvent[], ctx: FrameContext): void {
    const run = ctx.run;
    if (run !== this.run) this.onRunStart(run);
    for (const ev of events) this.handle(ev, ctx);
  }

  frame(ctx: FrameContext): void {
    const run = ctx.run;
    if (run !== this.run) this.onRunStart(run);
    const dt = clamp(run.time - this.lastSimTime, 0, 0.1);
    this.lastSimTime = run.time;
    const a = ctx.alpha;
    const p = run.player;
    const px = p.prevX + (p.x - p.prevX) * a;
    const pz = p.prevZ + (p.z - p.prevZ) * a;

    this.tracers.baseY = groundHeightAt(p.x, p.z);
    this.tracers.update(dt);
    this.tracers.sync(run.bullets, a);
    this.muzzle.update(dt);
    this.orbs.sync(run.orbs, a, run.time);
    const landed = this.crates.sync(run.crate, run.loot, run.time);
    if (landed) this.crateDust(landed.x, landed.z);
    this.spit.sync(run.spits, a, run.time);
    if (p.reviveShield > 0 && dt > 0) this.reviveAura(px, pz, dt);
    else this.auraDue = 0;
    this.glow.update(dt);
    this.solid.update(dt);
    this.blood.update(dt);
    this.acid.update(dt);
    this.cracks.update(dt);
    this.warnings.update(dt);
    // the blast's flash: full at once, gone over its seconds
    this.blastAge += dt;
    const BL = FX.blast.light;
    const k = clamp(1 - this.blastAge / BL.sec, 0, 1);
    this.blastLight.intensity = BL.intensity * k * k;
    this.lights.update(this.collectSpots(run, px, pz), px, pz, run.time);

    this.vignette.update(dt, p.maxHp > 0 ? p.hp / p.maxHp : 1, run.time);
    const v = Math.round(this.vignette.value * 1000) / 1000;
    if (v !== this.lastVignette) {
      this.lastVignette = v;
      this.opts.onVignette?.(v);
    }
  }

  private collectSpots(run: Run, px: number, pz: number): LitSpot[] {
    const out = this.spots;
    out.length = 0;
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(...litSpotsOf(run.map.chunk(cx + dx, cz + dz)));
    return out;
  }

  private handle(ev: RunEvent, ctx: FrameContext): void {
    const run = ctx.run;
    switch (ev.type) {
      case 'shot': {
        const gy = groundHeightAt(run.player.x, run.player.z);
        this.muzzle.spawn(ev.x, ev.z, ev.dirX, ev.dirZ, gy, FX.muzzle.scale[ev.weapon]);
        this.glow.emit({
          x: ev.x + ev.dirX * 0.2,
          y: gy + FX.gunHeight,
          z: ev.z + ev.dirZ * 0.2,
          count: 3,
          dir: [ev.dirX, 0.15, ev.dirZ],
          spread: 0.35,
          speed: [4, 9],
          life: [0.04, 0.09],
          size: [0.025, 0.04],
          stretch: 0.02,
          color: PAL.muzzle,
          colorEnd: PAL.ember,
        });
        break;
      }
      case 'bulletHit': {
        const y = groundHeightAt(run.player.x, run.player.z) + FX.gunHeight;
        if (ev.enemyId === null) this.sparks(ev.x, y, ev.z, -ev.dirX, -ev.dirZ);
        else this.bloodSpray(ev.x, y, ev.z, ev.dirX, ev.dirZ);
        if (ev.crit) this.critGlint(ev.x, y, ev.z, ev.dirX, ev.dirZ);
        break;
      }
      case 'playerDodged':
        this.dodgeStreaks(run.player.x, run.player.z, ev.fromX, ev.fromZ);
        break;
      case 'revived':
        this.reviveBurst(run.player.x, run.player.z);
        break;
      case 'crateHit':
        this.crateChips(ev.x, ev.z, ev.dirX, ev.dirZ);
        break;
      case 'crateBroken':
        this.crateBurst(ev.x, ev.z, ev.kind);
        break;
      case 'lootCollected':
        this.lootSparkle(ev.x, ev.z, ev.kind);
        break;
      case 'bulletExpired':
        this.tracers.fade(ev.x, ev.z, ev.dirX, ev.dirZ);
        break;
      case 'enemyDied': {
        // a Tank shot down with its fists up: the warning goes with it
        const slot = this.warningOf.get(ev.id);
        if (slot !== undefined) {
          this.warnings.remove(slot);
          this.warningOf.delete(ev.id);
        }
        // an Exploder leaves no body: its blast (below) is the effect
        if (ev.kind !== 'exploder') this.death(ev.kind, ev.x, ev.z, ev.dirX, ev.dirZ);
        break;
      }
      case 'tankWindup': {
        const S = FX.slam;
        // The ring lasts as long as the fists take to come down, whatever speeds them up or slows them.
        this.warningOf.set(ev.id, this.warnings.add(ev.x, ev.z, S.warnPerRadius * ev.radius, PAL.slamWarn, ev.sec, 0.12));
        break;
      }
      case 'tankSlam': {
        // The fists are down: the ring goes now, even if it had time left.
        const slot = this.warningOf.get(ev.id);
        if (slot !== undefined) this.warnings.remove(slot);
        this.warningOf.delete(ev.id);
        this.slam(ev.x, ev.z, ev.radius, ctx);
        break;
      }
      case 'tankStep': {
        const S = FX.slam;
        const d = Math.hypot(ev.x - run.player.x, ev.z - run.player.z);
        if (d < S.stepRange) ctx.camera.shake(S.stepShake * (1 - d / S.stepRange));
        break;
      }
      case 'explosion':
        this.blast(ev.x, ev.z, ctx);
        break;
      case 'spitLanded':
        this.splash(ev.x, ev.z);
        break;
      case 'playerHurt':
        this.vignette.hit(ev.amount, run.player.maxHp);
        ctx.camera.shake(
          ev.source === 'blast' ? FX.shake.blastHurt : ev.source === 'boss' || ev.source === 'slam' ? FX.shake.bossSwing : FX.shake.hurt,
        );
        break;
      case 'bossStep': {
        const d = Math.hypot(ev.x - run.player.x, ev.z - run.player.z);
        if (d < FX.shake.bossStepRange) ctx.camera.shake(FX.shake.bossStep * (1 - d / FX.shake.bossStepRange));
        this.solid.emit({
          x: ev.x,
          y: groundHeightAt(ev.x, ev.z) + 0.05,
          z: ev.z,
          count: 12,
          dir: [0, 1, 0],
          spread: 1.3,
          speed: [1.2, 3.2],
          life: [0.45, 0.9],
          size: [0.06, 0.14],
          color: PAL.dust,
          gravity: 7,
          drag: 1.5,
          floor: groundHeightAt(ev.x, ev.z) + 0.03,
        });
        break;
      }
      case 'xpCollected': {
        const P = FX.pickup;
        this.glow.emit({
          x: ev.x,
          y: groundHeightAt(ev.x, ev.z) + FX.orb.height,
          z: ev.z,
          count: P.count + Math.min(6, Math.round(ev.value)),
          dir: [0, 1, 0],
          spread: 0.9,
          speed: P.speed,
          life: P.life,
          size: P.size,
          stretch: 0.03,
          color: PAL.xpCore,
          colorEnd: PAL.xp,
          gravity: -1.5,
          drag: 3,
        });
        break;
      }
      case 'levelUp': {
        const p = run.player;
        this.glow.emit({
          x: p.x,
          y: groundHeightAt(p.x, p.z) + 0.2,
          z: p.z,
          count: 36,
          dir: [0, 1, 0],
          spread: 1.4,
          speed: [2.5, 5],
          life: [0.5, 0.9],
          size: [0.05, 0.09],
          stretch: 0.04,
          color: PAL.xpCore,
          colorEnd: PAL.xp,
          gravity: 2,
          drag: 2.5,
        });
        break;
      }
      default:
        break;
    }
  }

  /** A Tank's fists hit the ground: the street cracks, grit and dust burst out, the camera shakes. */
  private slam(x: number, z: number, radius: number, ctx: FrameContext): void {
    const S = FX.slam;
    const gy = groundHeightAt(x, z);
    this.cracks.add(x, z, S.crackPerRadius * radius, PAL.slamCrack, S.crackSec, S.crackFade);
    this.solid.emit({
      x,
      y: gy + 0.06,
      z,
      count: S.dust.count,
      dir: [0, 0.45, 0],
      spread: 1.6,
      speed: S.dust.speed,
      life: S.dust.life,
      size: S.dust.size,
      gravity: 2.5,
      drag: 2.2,
      floor: gy + 0.03,
      color: PAL.dust,
      colorEnd: PAL.dust,
    });
    this.solid.emit({
      x,
      y: gy + 0.1,
      z,
      count: S.chips.count,
      dir: [0, 1, 0],
      spread: 1.1,
      speed: S.chips.speed,
      life: S.chips.life,
      size: S.chips.size,
      gravity: 12,
      floor: gy + 0.02,
      color: PAL.asphalt,
      colorEnd: PAL.dust,
    });
    const p = ctx.run.player;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < S.shakeRange) ctx.camera.shake(S.shake * (1 - d / S.shakeRange));
  }

  /** An Exploder bursts: flash, fire and embers, smoke, gore, soot on the ground, a shake. */
  private blast(x: number, z: number, ctx: FrameContext): void {
    const B = FX.blast;
    const gy = groundHeightAt(x, z);
    const y = gy + B.light.height;
    this.blastLight.position.set(x, y, z);
    this.blastAge = 0;
    this.glow.emit({
      x,
      y,
      z,
      count: B.fire.count,
      dir: [0, 0.6, 0],
      spread: 1.7,
      speed: B.fire.speed,
      life: B.fire.life,
      size: B.fire.size,
      gravity: -1.5,
      drag: 3.5,
      color: PAL.blastCore,
      colorEnd: PAL.blastFire,
    });
    this.glow.emit({
      x,
      y,
      z,
      count: B.embers.count,
      dir: [0, 1, 0],
      spread: 1.5,
      speed: B.embers.speed,
      life: B.embers.life,
      size: B.embers.size,
      stretch: 0.04,
      gravity: 7,
      color: PAL.spark,
      colorEnd: PAL.ember,
    });
    this.solid.emit({
      x,
      y,
      z,
      count: B.smoke.count,
      dir: [0, 1, 0],
      spread: 1.4,
      speed: B.smoke.speed,
      life: B.smoke.life,
      size: B.smoke.size,
      gravity: -0.6,
      drag: 1.6,
      color: PAL.smoke,
      colorEnd: PAL.scorch,
    });
    this.solid.emit({
      x,
      y,
      z,
      count: B.gore.count,
      dir: [0, 0.8, 0],
      spread: 1.5,
      speed: B.gore.speed,
      life: B.gore.life,
      size: B.gore.size,
      gravity: 13,
      floor: gy + 0.02,
      color: PAL.zombieBloodWet,
      colorEnd: PAL.zombieBloodStain,
    });
    this.blood.add(x, z, B.scorchSize, PAL.scorch, B.scorchSec, B.scorchFade);
    const p = ctx.run.player;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < B.shakeRange) ctx.camera.shake(B.shake * (1 - d / B.shakeRange));
  }

  /** Wood chips thrown back toward the shooter where a round strikes the crate. */
  private crateChips(x: number, z: number, dirX: number, dirZ: number): void {
    const C = FX.crate.chips;
    const gy = groundHeightAt(x, z);
    this.solid.emit({
      x,
      y: gy + FX.gunHeight,
      z,
      count: C.count,
      dir: [-dirX, 0.6, -dirZ],
      spread: 0.9,
      speed: C.speed,
      life: C.life,
      size: C.size,
      gravity: 9,
      floor: gy + 0.02,
      color: PAL.crateOlive,
      colorEnd: PAL.crateOliveDark,
    });
  }

  /** The crate bursts into planks and dust, and a flash in the loot's colour shows what it held. */
  private crateBurst(x: number, z: number, kind: LootKind): void {
    const C = FX.crate;
    const gy = groundHeightAt(x, z);
    this.solid.emit({
      x,
      y: gy + 0.4,
      z,
      count: C.planks.count,
      dir: [0, 1, 0],
      spread: 1.3,
      speed: C.planks.speed,
      life: C.planks.life,
      size: C.planks.size,
      gravity: 11,
      floor: gy + 0.03,
      color: PAL.crateOlive,
      colorEnd: PAL.crateOliveDark,
    });
    this.crateDust(x, z);
    this.lootSparkle(x, z, kind);
  }

  private crateDust(x: number, z: number): void {
    const D = FX.crate.dust;
    const gy = groundHeightAt(x, z);
    this.solid.emit({
      x,
      y: gy + 0.08,
      z,
      count: D.count,
      dir: [0, 0.5, 0],
      spread: 1.5,
      speed: D.speed,
      life: D.life,
      size: D.size,
      gravity: 1.5,
      drag: 2.5,
      floor: gy + 0.03,
      color: PAL.dust,
      colorEnd: PAL.dust,
    });
  }

  /** A critical hit's glint (A3): hot, fast, short, flying on along the round. */
  private critGlint(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const C = FX.crit;
    this.glow.emit({
      x,
      y,
      z,
      count: C.count,
      dir: [dirX, 0.3, dirZ],
      spread: 0.8,
      speed: C.speed,
      life: C.life,
      size: C.size,
      stretch: C.stretch,
      color: PAL.blastCore,
      colorEnd: PAL.muzzle,
    });
  }

  /** A dodge (A2): pale streaks off the survivor's side, away from the blow. */
  private dodgeStreaks(x: number, z: number, fromX: number, fromZ: number): void {
    const D = FX.dodge;
    let dx = x - fromX;
    let dz = z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Sideways to the blow: the survivor slipped past it, not away from it.
    this.glow.emit({
      x,
      y: groundHeightAt(x, z) + D.height,
      z,
      count: D.count,
      dir: [-dz, 0.1, dx],
      spread: 1.6,
      speed: D.speed,
      life: D.life,
      size: D.size,
      stretch: D.stretch,
      color: PAL.tracer,
      colorEnd: PAL.tracer,
    });
  }

  /** The Revive (A5): a green burst rising from the survivor. */
  private reviveBurst(x: number, z: number): void {
    const R = FX.revive;
    this.glow.emit({
      x,
      y: groundHeightAt(x, z) + 0.3,
      z,
      count: R.burst,
      dir: [0, 1, 0],
      spread: 1.4,
      speed: R.speed,
      life: R.life,
      size: R.size,
      stretch: 0.03,
      color: PAL.xpCore,
      colorEnd: PAL.xp,
      gravity: -1,
      drag: 2,
    });
  }

  /** While the Revive's shield lasts (A5): green motes drifting up off the survivor. */
  private reviveAura(x: number, z: number, dt: number): void {
    const R = FX.revive;
    this.auraDue += R.auraPerSec * dt;
    const ground = groundHeightAt(x, z);
    while (this.auraDue >= 1) {
      this.auraDue -= 1;
      const a = this.fxRng.range(0, Math.PI * 2);
      const r = this.fxRng.range(0, R.auraRadius);
      this.glow.emit({
        x: x + Math.sin(a) * r,
        y: ground + this.fxRng.range(0.1, 1.6),
        z: z + Math.cos(a) * r,
        count: 1,
        dir: [0, 1, 0],
        spread: 0.3,
        speed: R.auraSpeed,
        life: R.auraLife,
        size: R.auraSize,
        color: PAL.xp,
        colorEnd: PAL.xpCore,
        drag: 1,
      });
    }
  }

  private lootSparkle(x: number, z: number, kind: LootKind): void {
    const P = FX.pickup;
    this.glow.emit({
      x,
      y: groundHeightAt(x, z) + FX.loot.height,
      z,
      count: FX.loot.burst,
      dir: [0, 1, 0],
      spread: 1,
      speed: P.speed,
      life: P.life,
      size: P.size,
      stretch: 0.03,
      color: LOOT_SIGNATURE[kind],
      colorEnd: LOOT_SIGNATURE[kind],
      gravity: -1.5,
      drag: 3,
    });
  }

  private sparks(x: number, y: number, z: number, nx: number, nz: number): void {
    const S = FX.sparks;
    this.glow.emit({
      x,
      y,
      z,
      count: S.count,
      dir: [nx, 0.45, nz],
      spread: 1.1,
      speed: S.speed,
      life: S.life,
      size: S.size,
      stretch: S.stretch,
      gravity: S.gravity,
      color: PAL.spark,
      colorEnd: PAL.ember,
    });
  }

  private bloodSpray(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const B = FX.blood;
    const gy = groundHeightAt(x, z);
    this.solid.emit({
      x,
      y,
      z,
      count: B.hitCount,
      dir: [dirX, 0.35, dirZ],
      spread: 0.75,
      speed: B.speed,
      life: B.life,
      size: B.size,
      gravity: B.gravity,
      floor: gy + 0.02,
      color: PAL.zombieBloodWet,
      colorEnd: PAL.zombieBloodStain,
    });
    if (this.rng.next() < B.hitStainChance) {
      const d = this.rng.range(0.4, 1.1);
      this.blood.add(x + dirX * d, z + dirZ * d, B.hitStainSize, PAL.zombieBloodStain, B.stainLife, B.stainFade);
    }
  }

  private death(kind: keyof typeof ENEMIES, x: number, z: number, dirX: number, dirZ: number): void {
    const B = FX.blood;
    const s = ENEMIES[kind].scale;
    const gy = groundHeightAt(x, z);
    this.solid.emit({
      x,
      y: gy + 0.9 * s,
      z,
      count: B.deathCount * Math.min(2.5, s),
      dir: [dirX * 0.6, 1, dirZ * 0.6],
      spread: 1.1,
      speed: [B.speed[0] * s, B.speed[1] * Math.sqrt(s)],
      life: B.life,
      size: [B.size[0] * Math.sqrt(s), B.size[1] * Math.sqrt(s)],
      gravity: B.gravity,
      floor: gy + 0.02,
      color: PAL.zombieBloodWet,
      colorEnd: PAL.zombieBloodStain,
    });
    this.blood.add(x + dirX * 0.4 * s, z + dirZ * 0.4 * s, B.deathStainSize * s, PAL.zombieBloodStain, B.stainLife, B.stainFade);
    if (kind === 'spitter') {
      // The acid sac bursts.
      this.glow.emit({
        x,
        y: gy + 1.2,
        z,
        count: 14,
        dir: [0, 1, 0],
        spread: 1.2,
        speed: [1.5, 3.5],
        life: [0.3, 0.6],
        size: [0.05, 0.1],
        gravity: 8,
        color: PAL.acid,
        colorEnd: PAL.acidDeep,
      });
    }
  }

  private splash(x: number, z: number): void {
    const S = FX.spit;
    const gy = groundHeightAt(x, z);
    this.acid.add(x, z, S.stainSize, PAL.acidPool, S.stainLife, S.stainFade);
    this.glow.emit({
      x,
      y: gy + 0.1,
      z,
      count: S.splashCount,
      dir: [0, 1, 0],
      spread: 1.25,
      speed: [1.5, 4.2],
      life: [0.25, 0.55],
      size: [0.05, 0.1],
      stretch: 0.03,
      gravity: 10,
      floor: gy + 0.03,
      color: PAL.acid,
      colorEnd: PAL.acidDeep,
    });
  }
}
