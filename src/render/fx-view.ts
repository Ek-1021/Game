/**
 * Every short-lived effect of a run, driven by the simulation's events and
 * state: muzzle flash and tracers, sparks and dark green blood, stains and
 * acid puddles, XP gems, spit in flight, lamp and fire light, camera shake,
 * the damage vignette and the cold of a crate's freeze. Effects run on the simulation clock, so they
 * freeze while the game is paused.
 */
import { PointLight, type Scene, type Texture } from 'three';
import type { App, AppSystem, FrameContext } from '../app/app';
import { ENEMIES, EXPLODER_BLAST, type LootKind, ORBS, WEAPONS } from '../config/balance';
import { PAL } from '../config/palette';
import { Rng } from '../core/rng';
import { CHUNK_SIZE, type ChunkLayout } from '../sim/city-layout';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { groundHeightAt } from './art/ground';
import { FLOOD_HEAD, LAMP_HEADS } from './art/props';
import { LAMP_MATCH } from './city-chunk';
import { LOOT_SIGNATURE, type SupplyRack } from './art/models/supply-rack';
import { CrateView } from './fx/crates';
import { Cold } from './fx/cold';
import { DamageVignette } from './fx/damage';
import { Decals } from './fx/decals';
import { FX } from './fx/fx-config';
import { GroundFrost } from './fx/ground-frost';
import { Mist } from './fx/mist';
import { MuzzleFlash } from './fx/muzzle';
import { Pulses } from './fx/pulse';
import { ScreenFrost } from './fx/screen-frost';
import type { GunRack } from './art/models/gun-rack';
import { Rockets } from './fx/rockets';
import { puffRadius } from '../sim/weapon-sim';
import { OrbView } from './fx/orbs';
import { ParticleSystem } from './fx/particles';
import { SpitView } from './fx/spit';
import { Flames } from './fx/flames';
import { type LitSpot, StreetLights } from './fx/streetlights';
import { Tracers } from './fx/tracers';
import { CAMERA } from './camera-rig';
import type { QualityProfile } from './quality';

export interface FxViewOptions {
  /** Receives the damage vignette strength (0..FX.vignette.max) whenever it changes. */
  onVignette?: (value: number) => void;
  /** Receives how cold a freeze has made it (0..1) whenever it changes, for the world's light. */
  onCold?: (value: number) => void;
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
    if (l.kind === 'flood') {
      out.push({ x: l.x, z: l.z, y: FLOOD_HEAD.y, kind: 'flood' });
      continue;
    }
    let y = LAMP_HEADS[0]!.y;
    for (const p of layout.props) {
      if (p.type !== 'streetlight') continue;
      const head = LAMP_HEADS[((p.variant % LAMP_HEADS.length) + LAMP_HEADS.length) % LAMP_HEADS.length]!;
      const hx = p.x + Math.sin(p.rot) * head.z;
      const hz = p.z + Math.cos(p.rot) * head.z;
      if (Math.abs(l.x - hx) < LAMP_MATCH && Math.abs(l.z - hz) < LAMP_MATCH) {
        y = head.y;
        break;
      }
    }
    out.push({ x: l.x, z: l.z, y, kind: 'street' });
  }
  spotCache.set(layout, out);
  return out;
}

/** Whether the player's device asks for less motion. */
const lessMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class FxView implements AppSystem {
  readonly tracers: Tracers;
  /** Rockets in flight (B3). */
  readonly rockets: Rockets;
  readonly muzzle: MuzzleFlash;
  readonly orbs: OrbView;
  readonly critOrbs: OrbView;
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
  /** The fires in the barrels. */
  readonly flames = new Flames(FX.barrel.max);
  readonly vignette = new DamageVignette();
  readonly crates = new CrateView();
  /** Soft air: cold vapour, breath, powder smoke. */
  readonly mist: Mist;
  /** Rings of light over the street: the magnet's, the freeze's. */
  readonly pulses = new Pulses(3);
  /** The freeze: ice on the screen's edges and on the street. */
  readonly screenFrost = new ScreenFrost(lessMotion());
  readonly groundFrost = new GroundFrost();

  private run: Run | null = null;
  private lastSimTime = 0;
  private lastVignette = -1;
  private readonly rng = new Rng(0xf00d);
  private readonly spots: LitSpot[] = [];
  private readonly barrels: LitSpot[] = [];
  /** Warning ring slot of each Tank whose fists are up. */
  private readonly warningOf = new Map<number, number>();
  private blastAge = Infinity;
  /** Motes owed to the Revive's aura (A5), carried from frame to frame so the rate holds at any frame rate. */
  private auraDue = 0;
  private readonly fxRng = new Rng(0x5eed);
  /** The effects a crate brings are to be drawn once, unseen, so that their shaders are ready when it is opened. */
  private cool = false;
  private readonly cold = new Cold();
  private lastCold = 0;
  /** Seconds since the survivor's last breath was seen. */
  private breathAge = 0;
  /** The flash now lit: its strength against an Exploder's, and how long it lasts. */
  private flash: { readonly share: number; readonly sec: number } = { share: 1, sec: FX.blast.light.sec };
  /** The powder keg's bursts still in the air, and the shake they have given the camera that it has not lost yet. */
  private powderLoad = 0;
  private powderShake = 0;

  constructor(
    scene: Scene,
    quality: QualityProfile,
    private readonly opts: FxViewOptions = {},
  ) {
    this.tracers = new Tracers(FX.tracer.max);
    this.rockets = new Rockets(FX.rocket.max);
    this.muzzle = new MuzzleFlash();
    this.orbs = new OrbView(ORBS.maxCount);
    this.critOrbs = new OrbView(ORBS.maxCount, 'crit');
    this.glow = new ParticleSystem(FX.particles.glow, 'additive', new Rng(0x9107));
    this.solid = new ParticleSystem(FX.particles.solid, 'normal', new Rng(0x5011d));
    this.spit = new SpitView(MAX_SPITS, this.glow);
    this.blood = new Decals(FX.decals.max, 'normal', new Rng(0xb100d), 'blood');
    this.acid = new Decals(MAX_ACID, 'additive', new Rng(0xac1d), 'acid');
    this.cracks = new Decals(FX.decals.cracks, 'normal', new Rng(0xc7ac), 'crack');
    this.warnings = new Decals(FX.decals.warnings, 'additive', new Rng(0x3a7), 'ring');
    this.warnings.mesh.material.opacity = FX.slam.warnStrength;
    const BL = FX.blast.light;
    this.blastLight = new PointLight(PAL.blastFire, 0, BL.distance, BL.decay);
    this.blastLight.name = 'blastLight';
    this.lights = new StreetLights(scene, quality);
    this.mist = new Mist(FX.mist);
    scene.add(
      this.blood.mesh,
      this.acid.mesh,
      this.cracks.mesh,
      this.warnings.mesh,
      this.blastLight,
      this.orbs.glows,
      this.orbs.gems,
      this.orbs.streaks,
      this.critOrbs.glows,
      this.critOrbs.gems,
      this.critOrbs.streaks,
      this.spit.shadows,
      this.spit.globs,
      this.solid.mesh,
      this.flames.mesh,
      this.tracers.mesh,
      this.rockets.mesh,
      this.glow.mesh,
      this.muzzle.flash,
      this.muzzle.light,
      this.crates.group,
      this.mist.mesh,
      this.pulses.group,
      this.groundFrost.mesh,
      this.screenFrost.mesh,
    );
    this.onQuality(quality);
  }

  /** Gives the effects the models they draw, once these have loaded. */
  equip(models: { guns: GunRack; supply: SupplyRack; splats: Texture }): void {
    for (const d of [this.blood, this.acid, this.cracks]) d.equip(models.splats);
    this.rockets.equip(models.guns);
    this.crates.equip(models.supply, models.guns);
    this.screenFrost.equip(models.supply.ice);
    this.groundFrost.equip(models.supply.ice);
    this.cool = true;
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
    this.mist.clear();
    this.pulses.clear();
    this.cold.reset();
    this.tellCold(0);
    this.screenFrost.reset();
    this.groundFrost.reset();
    this.breathAge = 0;
    this.powderLoad = 0;
    this.powderShake = 0;
  }

  onQuality(profile: QualityProfile): void {
    this.glow.scale = profile.particleScale;
    this.solid.scale = profile.particleScale;
    this.mist.scale = profile.particleScale;
    // Other lights, other shaders.
    this.cool = this.screenFrost.ready;
    this.lights.setQuality(profile);
    this.crates.onQuality(profile);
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
    this.rockets.baseY = this.tracers.baseY;
    this.rockets.sync(run.bullets, a);
    if (dt > 0) {
      this.rocketTrails(dt);
      this.flameStream(run, a, dt);
      this.burning(run, dt);
      this.napalmFires(run, dt);
    }
    this.muzzle.update(dt);
    this.orbs.sync(run.orbs, a, run.time);
    this.critOrbs.sync(run.orbs, a, run.time);
    const landed = this.crates.sync(run.crate, run.campCrates, run.loot, run.time);
    if (landed) this.crateDust(landed.x, landed.z);
    this.spit.sync(run.spits, a, run.time);
    if (p.reviveShield > 0 && dt > 0) this.reviveAura(px, pz, dt);
    else this.auraDue = 0;
    this.freezing(run, px, pz, dt);
    this.powderLoad *= Math.exp(-dt / FX.powder.loadSec);
    this.powderShake = Math.max(0, this.powderShake - CAMERA.shakeDecay * dt);
    this.mist.update(dt);
    this.pulses.update(dt);
    if (this.cool && this.cold.value === 0) {
      this.cool = false;
      for (const fx of [this.screenFrost, this.groundFrost, this.mist, this.pulses, this.flames]) fx.warm();
    }
    this.glow.update(dt);
    this.solid.update(dt);
    this.blood.update(dt);
    this.acid.update(dt);
    this.cracks.update(dt);
    this.warnings.update(dt);
    // the blast's flash: full at once, gone over its seconds
    this.blastAge += dt;
    const BL = FX.blast.light;
    const k = clamp(1 - this.blastAge / this.flash.sec, 0, 1);
    this.blastLight.intensity = BL.intensity * this.flash.share * k * k;
    this.lights.update(this.collectSpots(run, px, pz), px, pz, run.time);
    this.flames.update(this.barrels, px, pz, run.time);
    if (dt > 0) this.barrelSparks(px, pz, dt);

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
    this.barrels.length = 0;
    for (const s of out) if (s.kind === 'fire') this.barrels.push(s);
    // A napalm fire lights the street like any fire in the city (B3).
    for (const f of run.fires) if (f.alive) out.push({ x: f.x, z: f.z, y: FX.lamps.fire.height, kind: 'fire' });
    return out;
  }

  private handle(ev: RunEvent, ctx: FrameContext): void {
    const run = ctx.run;
    switch (ev.type) {
      case 'shot': {
        const gy = groundHeightAt(run.player.x, run.player.z);
        const h = WEAPONS[ev.weapon].flightHeight;
        this.muzzle.spawn(ev.x, ev.z, ev.dirX, ev.dirZ, gy, FX.muzzle.scale[ev.weapon], h);
        if (ev.weapon === 'rocket') this.backblast(ev.x, gy + h, ev.z, ev.dirX, ev.dirZ);
        // The flamethrower's flames are its own effect; only its pilot light flickers.
        if (ev.weapon === 'flamethrower') break;
        this.glow.emit({
          x: ev.x + ev.dirX * 0.2,
          y: gy + h,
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
        if (ev.kind === 'freeze') this.coldBurst(ev.x, ev.z);
        if (ev.kind === 'magnet') this.pulses.start(run.player.x, run.player.z, { ...FX.magnet.ring, color: LOOT_SIGNATURE.magnet });
        break;
      case 'boostEnded':
        if (ev.kind === 'freeze') this.iceBreaks(run);
        break;
      case 'bulletExpired':
        // A round's streak fades; a puff of flame's last flames are already in the air.
        if (ev.kind === 'round') this.tracers.fade(ev.x, ev.z, ev.dirX, ev.dirZ);
        break;
      case 'blast':
        if (ev.source === 'powder') this.powderBurst(ev.x, ev.z, ctx);
        else this.blast(ev.x, ev.z, ctx, ev.radius / EXPLODER_BLAST.radius, FX.burstShake[ev.source]);
        break;
      case 'fireStarted': {
        const N = FX.napalm;
        this.blood.add(ev.x, ev.z, 2 * ev.radius, PAL.scorch, ev.sec + N.scorchSec, N.scorchFade, 'blast');
        break;
      }
      case 'enemyDied': {
        // a Tank shot down with its fists up: the warning goes with it
        const slot = this.warningOf.get(ev.id);
        if (slot !== undefined) {
          this.warnings.remove(slot);
          this.warningOf.delete(ev.id);
        }
        // an Exploder leaves no body: its blast (below) is the effect
        if (ev.kind !== 'exploder') this.death(ev.kind, ev.x, ev.z, ev.dirX, ev.dirZ);
        if (run.boosts.freeze > 0) this.iceChips(ev.x, ev.z, ENEMIES[ev.kind].scale);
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
        this.blast(ev.x, ev.z, ctx, 1, FX.blast.shake);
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
          color: ev.crit ? PAL.critXpCore : PAL.xpCore,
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

  /** The cold while a freeze lasts: ice on the screen and the street, vapour off the frozen, the survivor's breath. */
  private freezing(run: Run, px: number, pz: number, dt: number): void {
    const F = FX.freeze;
    const cold = this.cold.update(run, dt, F.screen.growSec);
    this.tellCold(cold);
    this.screenFrost.sync(cold, dt);
    this.groundFrost.sync(cold, dt);
    if (cold <= 0 || dt <= 0) return;
    this.breathAge += dt;
    if (this.breathAge >= F.breath.every) {
      this.breathAge = 0;
      const B = F.breath;
      const f = run.player.facing;
      this.mist.puff({ ...B, x: px + Math.sin(f) * B.ahead, y: groundHeightAt(px, pz) + B.height, z: pz + Math.cos(f) * B.ahead, color: PAL.frost });
    }
    // One of the frozen at a time, whoever is near: the vapour costs the same for five of them as for two hundred.
    const S = F.smoke;
    for (let n = this.due(S.perSec * this.mist.scale, dt); n > 0; n--) {
      const e = run.enemies[Math.floor(this.fxRng.next() * run.enemies.length)];
      if (!e || !e.alive || e.emerge > 0 || Math.hypot(e.x - px, e.z - pz) > S.reach) continue;
      this.mist.puff({ ...S, count: 1, x: e.x, y: groundHeightAt(e.x, e.z) + this.fxRng.range(0.5, 1.5) * e.scale, z: e.z, color: PAL.frost });
    }
  }

  private tellCold(cold: number): void {
    if (cold === this.lastCold) return;
    this.lastCold = cold;
    this.opts.onCold?.(cold);
  }

  /** The bottle bursts: a ring of cold light, vapour rolling out over the street, glints of ice; the street freezes. */
  private coldBurst(x: number, z: number): void {
    const F = FX.freeze;
    const gy = groundHeightAt(x, z);
    this.pulses.start(x, z, { ...F.ring, color: PAL.frost });
    this.groundFrost.start(x, z);
    this.mist.puff({ ...F.vapour, x, y: gy + 0.35, z, ring: 0.4, color: PAL.frost });
    this.glow.emit({ ...F.glints, x, y: gy + 0.6, z, dir: [0, 0.4, 0], spread: 1.5, gravity: 3, drag: 2, color: PAL.frost, colorEnd: PAL.frostDeep });
  }

  /** The freeze is over: the ice cracks off the zombies nearest to the survivor. */
  private iceBreaks(run: Run): void {
    const p = run.player;
    const near = run.enemies
      .filter((e) => e.alive && e.emerge <= 0)
      .map((e) => ({ e, d: Math.hypot(e.x - p.x, e.z - p.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, FX.freeze.breakBodies);
    for (const { e } of near) this.iceChips(e.x, e.z, e.scale);
  }

  /** Bits of ice off a frozen body. */
  private iceChips(x: number, z: number, scale: number): void {
    const C = FX.freeze.chips;
    const gy = groundHeightAt(x, z);
    this.solid.emit({ ...C, x, y: gy + scale, z, dir: [0, 0.6, 0], spread: 1.7, floor: gy + 0.02, color: PAL.frost, colorEnd: PAL.frostDeep });
  }

  /**
   * One zombie of a powder keg chain goes off. Dozens can in a second, so a
   * burst throws less the more of them are still in the air, soot is laid only
   * while they are few, the flash is lit a few times a second at most, and the
   * shakes of a whole chain together stay within one burst's.
   */
  private powderBurst(x: number, z: number, ctx: FrameContext): void {
    const P = FX.powder;
    const load = this.powderLoad++;
    const share = Math.max(P.least, 1 / (1 + load * P.thin));
    const gy = groundHeightAt(x, z);
    const y = gy + 0.8;
    if (this.blastAge >= P.flash.sec) {
      this.blastLight.position.set(x, y, z);
      this.blastAge = 0;
      this.flash = P.flash;
    }
    // Over the bodies' heads, so that the one that went off does not hide its own fire.
    this.mist.puff({ ...P.ball, count: P.ball.count / this.mist.scale, x, y: y + 0.5, z, color: PAL.blastFire, lit: true });
    this.mist.puff({ ...P.core, count: P.core.count / this.mist.scale, x, y: y + 0.6, z, color: PAL.blastCore, lit: true });
    this.glow.emit({ ...P.fire, count: P.fire.count * share, x, y, z, dir: [0, 0.5, 0], spread: 1.7, gravity: -1.5, drag: 4, color: PAL.blastCore, colorEnd: PAL.blastFire });
    this.glow.emit({ ...P.embers, count: P.embers.count * share, x, y, z, dir: [0, 1, 0], spread: 1.4, stretch: 0.04, gravity: 8, color: PAL.spark, colorEnd: PAL.ember });
    if (this.fxRng.next() < share) this.mist.puff({ ...P.smoke, x, y, z, ring: 0.2, color: PAL.smoke });
    if (load < P.scorch.maxLoad) this.blood.add(x, z, P.scorch.size, PAL.scorch, P.scorch.sec, P.scorch.fade, 'soot');
    const p = ctx.run.player;
    const d = Math.hypot(x - p.x, z - p.z);
    const shake = Math.max(0, FX.burstShake.powder * (1 - d / FX.blast.shakeRange) - this.powderShake);
    if (shake > 0) {
      this.powderShake += shake;
      ctx.camera.shake(shake);
    }
  }

  /**
   * A blast at (x, z): an Exploder's at `size` 1; a rocket's or an Explosive
   * Bullet's (beta 1.2) with its fire, smoke and soot grown or shrunk by its
   * radius against the Exploder's, and its own camera `shake`.
   */
  private blast(x: number, z: number, ctx: FrameContext, size: number, shake: number): void {
    const B = FX.blast;
    const n = (count: number) => Math.max(1, Math.round(count * Math.min(2, size)));
    const grow = (r: readonly [number, number]): [number, number] => [r[0] * Math.sqrt(size), r[1] * Math.sqrt(size)];
    const gy = groundHeightAt(x, z);
    const y = gy + B.light.height;
    this.blastLight.position.set(x, y, z);
    this.blastAge = 0;
    this.flash = { share: 1, sec: B.light.sec };
    this.glow.emit({
      x,
      y,
      z,
      count: n(B.fire.count),
      dir: [0, 0.6, 0],
      spread: 1.7,
      speed: grow(B.fire.speed),
      life: B.fire.life,
      size: grow(B.fire.size),
      gravity: -1.5,
      drag: 3.5,
      color: PAL.blastCore,
      colorEnd: PAL.blastFire,
    });
    this.glow.emit({
      x,
      y,
      z,
      count: n(B.embers.count),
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
      count: n(B.smoke.count),
      dir: [0, 1, 0],
      spread: 1.4,
      speed: B.smoke.speed,
      life: B.smoke.life,
      size: grow(B.smoke.size),
      gravity: -0.6,
      drag: 1.6,
      color: PAL.smoke,
      colorEnd: PAL.scorch,
    });
    this.solid.emit({
      x,
      y,
      z,
      count: n(B.gore.count),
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
    this.blood.add(x, z, B.scorchSize * size, PAL.scorch, B.scorchSec, B.scorchFade, 'blast');
    const p = ctx.run.player;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < B.shakeRange) ctx.camera.shake(shake * (1 - d / B.shakeRange));
  }

  /** A whole number of particles for `rate` a second over `dt`: the fraction left decides one more by chance. */
  private due(rate: number, dt: number): number {
    const n = rate * dt;
    const whole = Math.floor(n);
    return whole + (this.fxRng.next() < n - whole ? 1 : 0);
  }

  /** The rocket leaves the tube (B3): smoke and fire out of the venturi behind the soldier. */
  private backblast(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const R = FX.rocket.backblast;
    const bx = x - dirX * R.behind;
    const bz = z - dirZ * R.behind;
    this.solid.emit({
      x: bx,
      y,
      z: bz,
      count: R.smoke.count,
      dir: [-dirX, 0.1, -dirZ],
      spread: 0.5,
      speed: R.smoke.speed,
      life: R.smoke.life,
      size: R.smoke.size,
      gravity: -0.5,
      drag: 2.2,
      color: PAL.smoke,
      colorEnd: PAL.scorch,
    });
    this.glow.emit({
      x: bx,
      y,
      z: bz,
      count: R.fire.count,
      dir: [-dirX, 0, -dirZ],
      spread: 0.35,
      speed: R.fire.speed,
      life: R.fire.life,
      size: R.fire.size,
      drag: 4,
      color: PAL.blastCore,
      colorEnd: PAL.blastFire,
    });
  }

  /** Smoke left behind each rocket every `trailSpacing` metres, and its motor's glow (B3). */
  private rocketTrails(dt: number): void {
    const R = FX.rocket;
    // One puff of smoke each trailSpacing metres the rocket flies.
    const smokePerSec = WEAPONS.rocket.bulletSpeed / R.trailSpacing;
    for (const r of this.rockets.spots) {
      this.solid.emit({
        x: r.x - r.dirX * 0.32,
        y: r.y,
        z: r.z - r.dirZ * 0.32,
        count: this.due(smokePerSec, dt),
        spread: Math.PI,
        speed: R.trail.speed,
        life: R.trail.life,
        size: R.trail.size,
        gravity: -0.3,
        drag: 1.5,
        color: PAL.smoke,
        colorEnd: PAL.scorch,
      });
      this.glow.emit({
        x: r.x - r.dirX * 0.33,
        y: r.y,
        z: r.z - r.dirZ * 0.33,
        count: this.due(R.motor.perSec, dt),
        dir: [-r.dirX, 0, -r.dirZ],
        spread: 0.3,
        speed: R.motor.speed,
        life: R.motor.life,
        size: R.motor.size,
        color: PAL.blastCore,
        colorEnd: PAL.blastFire,
      });
    }
  }

  /** Each puff of flame in flight sheds flames the size of its ball (B4): the stream widens as it goes. */
  private flameStream(run: Run, alpha: number, dt: number): void {
    const F = FX.flame;
    const gy = this.tracers.baseY;
    for (const b of run.bullets) {
      if (!b.alive || b.kind !== 'flame') continue;
      const x = b.prevX + (b.x - b.prevX) * alpha;
      const z = b.prevZ + (b.z - b.prevZ) * alpha;
      const r = puffRadius(b);
      const y = gy + WEAPONS[b.weapon].flightHeight;
      this.glow.emit({
        x,
        y,
        z,
        count: this.due(F.perSec, dt),
        dir: [b.dirX, 0.3, b.dirZ],
        spread: 1.2,
        speed: F.speed,
        life: F.life,
        size: [F.size[0] * r, F.size[1] * r],
        gravity: -F.rise,
        drag: 2,
        color: PAL.blastCore,
        colorEnd: PAL.blastFire,
      });
      if (this.fxRng.next() < F.smokeChance * F.perSec * dt) {
        this.solid.emit({
          x,
          y: y + r * 0.5,
          z,
          count: 1,
          dir: [0, 1, 0],
          spread: 0.6,
          speed: F.smoke.speed,
          life: F.smoke.life,
          size: F.smoke.size,
          gravity: -0.6,
          drag: 1.2,
          color: PAL.smoke,
          colorEnd: PAL.scorch,
        });
      }
    }
  }

  /** Flames lick up every burning zombie (B4) while it burns. */
  private burning(run: Run, dt: number): void {
    const B = FX.burning;
    for (const e of run.enemies) {
      if (!e.alive || e.burnLeft <= 0) continue;
      const gy = groundHeightAt(e.x, e.z);
      const count = this.due(B.perSec, dt);
      for (let i = 0; i < count; i++) {
        const a = this.fxRng.next() * Math.PI * 2;
        const rr = this.fxRng.next() * B.spread;
        this.glow.emit({
          x: e.x + Math.cos(a) * rr,
          y: gy + B.height[0] + this.fxRng.next() * (B.height[1] - B.height[0]),
          z: e.z + Math.sin(a) * rr,
          count: 1,
          dir: [0, 1, 0],
          spread: 0.5,
          speed: B.speed,
          life: B.life,
          size: B.size,
          gravity: -1.5,
          drag: 1.5,
          color: PAL.blastCore,
          colorEnd: PAL.blastFire,
        });
      }
    }
  }

  /** Sparks and a little smoke over the barrels that burn nearby. */
  private barrelSparks(px: number, pz: number, dt: number): void {
    const B = FX.barrel;
    for (const s of this.barrels) {
      if (Math.hypot(s.x - px, s.z - pz) > B.reach) continue;
      const y = groundHeightAt(s.x, s.z) + B.mouth;
      const [x, z] = [s.x + this.fxRng.range(-0.15, 0.15), s.z + this.fxRng.range(-0.15, 0.15)];
      const count = this.due(B.sparks.perSec, dt);
      if (count > 0) this.glow.emit({ ...B.sparks, count, x, y: y + 0.3, z, dir: [0, 1, 0], spread: 0.35, stretch: 0.03, gravity: -0.6, color: PAL.spark, colorEnd: PAL.ember });
      if (this.due(B.smoke.perSec * this.mist.scale, dt) > 0) this.mist.puff({ ...B.smoke, count: 1 / this.mist.scale, x, y: y + 0.85, z, color: PAL.smoke });
    }
  }

  /** Flames over every napalm fire on the ground (B3), more on a wider one. */
  private napalmFires(run: Run, dt: number): void {
    const N = FX.napalm;
    for (const f of run.fires) {
      if (!f.alive) continue;
      const gy = groundHeightAt(f.x, f.z);
      // Dying down over its last second.
      const fade = Math.min(1, f.left);
      const count = this.due(N.perSecPerM2 * Math.PI * f.radius * f.radius * fade, dt);
      for (let i = 0; i < count; i++) {
        const a = this.fxRng.next() * Math.PI * 2;
        const rr = Math.sqrt(this.fxRng.next()) * f.radius;
        const x = f.x + Math.cos(a) * rr;
        const z = f.z + Math.sin(a) * rr;
        this.glow.emit({
          x,
          y: gy + 0.05,
          z,
          count: 1,
          dir: [0, 1, 0],
          spread: 0.4,
          speed: N.speed,
          life: N.life,
          size: N.size,
          gravity: -1.2,
          drag: 1.2,
          color: PAL.blastCore,
          colorEnd: PAL.blastFire,
        });
        if (this.fxRng.next() < N.smokeChance) {
          this.solid.emit({
            x,
            y: gy + 0.4,
            z,
            count: 1,
            dir: [0, 1, 0],
            spread: 0.5,
            speed: N.smoke.speed,
            life: N.smoke.life,
            size: N.smoke.size,
            gravity: -0.5,
            drag: 1,
            color: PAL.smoke,
            colorEnd: PAL.scorch,
          });
        }
      }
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
