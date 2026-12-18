/**
 * Every short-lived effect of a run, driven by the simulation's events and
 * state: muzzle flash and tracers, sparks and dark green blood, stains and
 * acid puddles, XP gems, spit in flight, lamp and fire light, camera shake
 * and the damage vignette. Effects run on the simulation clock, so they
 * freeze while the game is paused.
 */
import type { Scene } from 'three';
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
  readonly lights: StreetLights;
  readonly vignette = new DamageVignette();
  readonly crates = new CrateView();

  private run: Run | null = null;
  private lastSimTime = 0;
  private lastVignette = -1;
  private readonly rng = new Rng(0xf00d);
  private readonly spots: LitSpot[] = [];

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
    this.lights = new StreetLights(scene, quality);
    scene.add(
      this.blood.mesh,
      this.acid.mesh,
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
    this.glow.update(dt);
    this.solid.update(dt);
    this.blood.update(dt);
    this.acid.update(dt);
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
        this.muzzle.spawn(ev.x, ev.z, ev.dirX, ev.dirZ, gy, ev.weapon === 'rifle' ? FX.muzzle.rifleScale : 1);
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
        break;
      }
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
      case 'enemyDied':
        this.death(ev.kind, ev.x, ev.z, ev.dirX, ev.dirZ);
        break;
      case 'spitLanded':
        this.splash(ev.x, ev.z);
        break;
      case 'playerHurt':
        this.vignette.hit(ev.amount, run.player.maxHp);
        ctx.camera.shake(ev.source === 'boss' ? FX.shake.bossSwing : FX.shake.hurt);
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
          count: P.count + Math.min(6, ev.value),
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
