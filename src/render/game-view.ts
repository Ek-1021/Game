/**
 * Simulation → scene for the characters: the survivor (one RigView), every
 * zombie (one CrowdRenderer per rig: walkers, spitters, Runners, Tanks,
 * Exploders, the boss), contact shadows and the warm light carried around
 * the survivor. An Exploder that burst leaves nothing to draw.
 *
 * Positions blend between the last two fixed steps with ctx.alpha; headings
 * turn smoothly the short way round. Animation runs on simulation time, so
 * everything freezes while the game is paused or on the level-up cards.
 */
import { Color, Matrix4, PointLight, type Scene, Vector3 } from 'three';
import type { AppSystem, FrameContext } from '../app/app';
import { RUN, type WeaponId } from '../config/balance';
import { PAL } from '../config/palette';
import { headingOf } from '../core/vec2';
import { dualPistolsInHands } from '../sim/attachments';
import { enemySpeed } from '../sim/enemy-sim';
import type { Enemy } from '../sim/entities';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { groundHeightAt } from './art/ground';
import { createFlatMaterial, flashPatch, ghostPatch } from './art/material';
import { buildExploderRig } from './art/models/exploder';
import { buildRunnerRig } from './art/models/runner';
import { buildSpitterRig } from './art/models/spitter';
import { buildSurvivorRig, stowGun, withDualPistols, withGunInHand } from './art/models/survivor';
import { HoseView } from './hose-view';
import { isLongGun } from './art/models/guns';
import { attachmentActive, ownedGuns } from '../sim/stats';
import { buildTankRig } from './art/models/tank';
import { buildWalkerRig } from './art/models/walker';
import { CrowdRenderer } from './crowd';
import { NightView } from './night-view';
import { approachAngle, attackStage, enemyDying, enemyRootY, exploderFuse } from './enemy-anim';
import { BlobShadows } from './fx/blob-shadows';
import type { QualityProfile } from './quality';
import {
  type ExploderPoseInput,
  poseExploder,
  poseRunner,
  poseSpitter,
  poseSurvivor,
  poseTank,
  poseWalker,
  type RunnerPoseInput,
  type SpitterPoseInput,
  type TankPoseInput,
  type WalkerPoseInput,
} from './rig/poses';
import { createPose, type Pose, type RigDef } from './rig/rig';
import { RigView } from './rig/rig-view';


/** Look of the character layer; tuned from screenshots. */
export const CHARACTER_VIEW = {
  maxWalkers: 320,
  maxSpitters: 160,
  maxRunners: 96,
  /** Two alive at most (TANK_SLAM.maxAlive), and their bodies while they fall. */
  maxTanks: 4,
  maxExploders: 96,
  maxBosses: 2,
  /** An Exploder's belly starts to quicken this far (m) beyond its trigger distance. */
  exploderFuseRange: 6,
  /** Emissive strength of a full hit flash (1 = the whole flash colour). */
  hitFlash: 0.6,
  /** Heading catch-up rates (per second). */
  enemyTurnRate: 10,
  playerTurnRate: 18,
  /** Walk blend catch-up rate (per second). */
  movingRate: 8,
  /** Low ready ↔ aimed blend rate (per second). */
  aimRate: 9,
  /** Recoil decay (per second, exponential). */
  recoilDecay: 14,
  /** Largest upper-body twist toward the aim (rad). */
  maxAimTwist: 1.1,
  /** Contact shadow radius = collision radius × this. */
  blobScale: 1.45,
  playerBlobRadius: 0.5,
  /** Warm light around the survivor (night readability). */
  playerLight: { intensity: 9, distance: 12, decay: 1.5, height: 3.2 },
  /**
   * A Runner under the stealth cheat (Y4) while it runs: Eren, "Böyle
   * şeffaf olsun. Sınırları çok böyle hafif belirgin, çok hafif."
   */
  stealth: { opacity: 0.05, rimOpacity: 0.3, rimPower: 3, rimMix: 0.65, hitOpacity: 0.7 },
} as const;

interface EnemyVisual {
  facing: number;
  moving: number;
  /** Frame stamp of the last frame the zombie was seen (vanished ones are swept). */
  seen: number;
}

const _root = new Matrix4();
const _scale = new Vector3();
const walkerIn: WalkerPoseInput = { phase: 0, moving: 0, attack: 'none', attackT: 0, dying: 0, seed: 0 };
const spitterIn: SpitterPoseInput = { phase: 0, moving: 0, attack: 'none', attackT: 0, dying: 0, seed: 0 };
const runnerIn: RunnerPoseInput = { phase: 0, moving: 0, attack: 'none', attackT: 0, dying: 0, seed: 0 };
const tankIn: TankPoseInput = { phase: 0, moving: 0, attack: 'none', attackT: 0, dying: 0, seed: 0 };
const exploderIn: ExploderPoseInput = { phase: 0, moving: 0, fuse: 0, dying: 0, seed: 0 };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Per-instance variety 0..1 from the zombie id (golden-ratio scatter). */
const seedOf = (id: number) => (id * 0.6180339887) % 1;

export class GameView implements AppSystem {
  readonly walkers: CrowdRenderer;
  readonly spitters: CrowdRenderer;
  readonly runners: CrowdRenderer;
  /** Runners under the stealth cheat while they run (Y4): the same rig, drawn as ghosts. */
  readonly ghostRunners: CrowdRenderer;
  readonly tanks: CrowdRenderer;
  readonly exploders: CrowdRenderer;
  readonly bosses: CrowdRenderer;
  readonly survivor: RigView;
  /** The flamethrower's hose, drawn with the survivor (beta 1.2). */
  readonly hose: HoseView;
  readonly blobs: BlobShadows;
  /** The night's sight (Y7): writes the dark's uniforms and says which zombies are drawn. */
  readonly night = new NightView();
  readonly light: PointLight;
  /** Survivor recoil 0..1 (1 right after a shot). */
  recoil = 0;
  /** The left pistol's recoil with the dual pistols (X7), likewise. */
  recoilLeft = 0;

  private run: Run | null = null;
  private readonly visuals = new Map<number, EnemyVisual>();
  private stamp = 0;
  private lastSimTime = 0;
  private playerFacing = 0;
  private aim = 0;
  /** The left pistol's low ready ↔ aimed blend (X7). */
  private aimLeft = 0;
  private readonly survivorPose: Pose;
  /**
   * Every survivor rig the game can show, by `survivorLook`: the gun in the
   * hands, the gun put away (U8; beta 1.0: any long gun on the back), with or
   * without the dual pistols (X7), the M4A1 with or without its drum (Z4).
   */
  private readonly survivorRigs: ReadonlyMap<string, RigDef>;
  private readonly walkerPose: Pose;
  private readonly spitterPose: Pose;
  private readonly runnerPose: Pose;
  private readonly tankPose: Pose;
  private readonly exploderPose: Pose;
  /** The survivor's position this frame (Exploders pulse by their distance to it). */
  private playerX = 0;
  private playerZ = 0;

  constructor(scene: Scene, quality: QualityProfile) {
    const flash = new Color(PAL.hitFlash).multiplyScalar(CHARACTER_VIEW.hitFlash);
    const crowdMaterial = createFlatMaterial({ patches: [flashPatch(flash)] });
    const walkerRig = buildWalkerRig();
    const spitterRig = buildSpitterRig();
    this.walkers = new CrowdRenderer(walkerRig, CHARACTER_VIEW.maxWalkers, crowdMaterial);
    this.spitters = new CrowdRenderer(spitterRig, CHARACTER_VIEW.maxSpitters, crowdMaterial);
    const runnerRig = buildRunnerRig();
    const tankRig = buildTankRig();
    const exploderRig = buildExploderRig();
    this.runners = new CrowdRenderer(runnerRig, CHARACTER_VIEW.maxRunners, crowdMaterial);
    const ghostMaterial = createFlatMaterial({
      transparent: true,
      depthWrite: false,
      patches: [flashPatch(flash), ghostPatch(new Color(PAL.ghostRim), CHARACTER_VIEW.stealth)],
    });
    this.ghostRunners = new CrowdRenderer(runnerRig, CHARACTER_VIEW.maxRunners, ghostMaterial);
    this.tanks = new CrowdRenderer(tankRig, CHARACTER_VIEW.maxTanks, crowdMaterial);
    this.exploders = new CrowdRenderer(exploderRig, CHARACTER_VIEW.maxExploders, crowdMaterial);
    this.bosses = new CrowdRenderer(buildWalkerRig(), CHARACTER_VIEW.maxBosses, crowdMaterial);
    this.walkerPose = createPose(walkerRig);
    this.spitterPose = createPose(spitterRig);
    this.runnerPose = createPose(runnerRig);
    this.tankPose = createPose(tankRig);
    this.exploderPose = createPose(exploderRig);

    const survivorRig = buildSurvivorRig('pistol');
    // Every build up front: swapping guns at a level-up or mid-fight must not
    // stall a frame. Putting a gun away bakes nothing again (stowGun), the
    // dual pistols bake only the left hand and thigh again, and another gun
    // held the same way only the right hand (withGunInHand).
    this.survivorRigs = buildSurvivorRigs(survivorRig);
    this.survivor = new RigView(survivorRig, createFlatMaterial(), quality.shadows);
    this.survivor.name = 'survivor';
    this.hose = new HoseView(quality.shadows);
    this.survivor.add(this.hose.mesh);
    this.survivorPose = createPose(survivorRig);

    const V = CHARACTER_VIEW;
    this.blobs = new BlobShadows(V.maxWalkers + V.maxSpitters + V.maxRunners + V.maxTanks + V.maxExploders + V.maxBosses + 1);

    const L = CHARACTER_VIEW.playerLight;
    this.light = new PointLight(PAL.playerLight, L.intensity, L.distance, L.decay);
    this.light.name = 'playerLight';

    scene.add(
      ...this.crowds().map((c) => c.group),
      this.survivor,
      this.blobs.mesh,
      this.light,
    );
    this.onQuality(quality);
  }

  onRunStart(run: Run): void {
    this.run = run;
    this.visuals.clear();
    this.lastSimTime = run.time;
    this.playerFacing = run.player.facing;
    this.aim = 0;
    this.aimLeft = 0;
    this.recoil = 0;
    this.recoilLeft = 0;
  }

  onEvents(events: readonly RunEvent[]): void {
    for (const ev of events) {
      if (ev.type !== 'shot') continue;
      if (ev.hand === 'left') this.recoilLeft = 1;
      else this.recoil = 1;
    }
  }

  onQuality(profile: QualityProfile): void {
    // Hundreds of zombies in the shadow pass only where the GPU can afford it;
    // blob shadows ground them everywhere.
    const crowdShadows = profile.shadows && profile.level === 'high';
    for (const c of [this.walkers, this.spitters, this.runners, this.exploders]) c.setShadows(crowdShadows);
    // The few big ones cast real shadows wherever shadows are on.
    this.tanks.setShadows(profile.shadows);
    this.bosses.setShadows(profile.shadows);
    for (const m of this.survivor.meshes) m.castShadow = profile.shadows;
  }

  frame(ctx: FrameContext): void {
    const run = ctx.run;
    if (run !== this.run) this.onRunStart(run);
    // Animation clock = simulation clock: frozen while paused.
    const dt = clamp(run.time - this.lastSimTime, 0, 0.1);
    this.lastSimTime = run.time;
    const a = ctx.alpha;
    const t = run.time;
    this.stamp++;

    this.blobs.begin();
    this.drawSurvivor(run, a, t, dt);
    // At night only what Kerem sees is drawn, from where and the way he is drawn now.
    this.night.update(run, ctx.screen, this.playerX, this.playerZ, this.playerFacing);
    const crowds = this.crowds();
    for (const c of crowds) c.begin();
    const turnK = 1 - Math.exp(-CHARACTER_VIEW.enemyTurnRate * dt);
    const moveK = 1 - Math.exp(-CHARACTER_VIEW.movingRate * dt);
    for (const e of run.enemies) this.drawEnemy(run, e, a, t, turnK, moveK);
    for (const c of crowds) c.end();
    this.blobs.end();

    for (const [id, v] of this.visuals) if (v.seen !== this.stamp) this.visuals.delete(id);
  }

  /** Every zombie crowd, in drawing order. */
  crowds(): CrowdRenderer[] {
    // The ghosts last: see-through bodies are drawn over what stands behind them.
    return [this.walkers, this.spitters, this.runners, this.tanks, this.exploders, this.bosses, this.ghostRunners];
  }

  /** Zombies with a remembered heading/walk blend (for tests and debugging). */
  trackedEnemies(): number {
    return this.visuals.size;
  }

  private drawSurvivor(run: Run, a: number, t: number, dt: number): void {
    const p = run.player;
    const V = CHARACTER_VIEW;
    const x = p.prevX + (p.x - p.prevX) * a;
    const z = p.prevZ + (p.z - p.prevZ) * a;
    this.playerFacing = approachAngle(this.playerFacing, p.facing, 1 - Math.exp(-V.playerTurnRate * dt));
    const aimK = 1 - Math.exp(-V.aimRate * dt);
    this.aim += ((p.aiming ? 1 : 0) - this.aim) * aimK;
    this.recoil *= Math.exp(-V.recoilDecay * dt);
    this.recoilLeft *= Math.exp(-V.recoilDecay * dt);
    const dual = dualPistolsInHands(p);
    this.aimLeft += ((dual && p.offhand.aiming ? 1 : 0) - this.aimLeft) * aimK;

    const speed = Math.hypot(p.vx, p.vz);
    const moveRel = speed > 0.05 ? wrap(headingOf(p.vx, p.vz) - this.playerFacing) : 0;
    const aimRel = p.aiming ? clamp(wrap(headingOf(p.aimX, p.aimZ) - this.playerFacing), -V.maxAimTwist, V.maxAimTwist) : 0;
    const weapon = p.stats.weapon;
    const stowed = ownedGuns(p.levels).find((g) => g !== weapon) ?? null;
    const drum = attachmentActive('militaryDrum', p.levels, p.attachments);
    this.survivor.useRig(this.survivorRigs.get(survivorLook(weapon, stowed, p.attachments.dualPistols, drum))!);
    // The left pistol points where it aims; idle, it follows the right one.
    const leftRel = p.offhand.aiming
      ? clamp(wrap(headingOf(p.offhand.aimX, p.offhand.aimZ) - this.playerFacing), -V.maxAimTwist, V.maxAimTwist)
      : aimRel;
    poseSurvivor(this.survivorPose, t, {
      phase: p.animPhase,
      moveSpeed: speed,
      moveAngleRel: moveRel,
      aimAngleRel: aimRel,
      aim: this.aim,
      recoil: this.recoil,
      weapon,
      ...(dual ? { offhand: { aimAngleRel: leftRel, aim: this.aimLeft, recoil: this.recoilLeft } } : {}),
    });
    const gy = groundHeightAt(x, z);
    this.survivor.position.set(x, gy, z);
    this.survivor.rotation.y = this.playerFacing;
    this.survivor.apply(this.survivorPose);
    this.drawHose(weapon);

    this.playerX = x;
    this.playerZ = z;
    const L = V.playerLight;
    this.light.position.set(x, gy + L.height, z);
    this.blobs.add(x, z, V.playerBlobRadius, gy);
  }

  /** The flamethrower's hose from the pack to the wand (beta 1.2), while the wand is in the hands. */
  private drawHose(weapon: WeaponId): void {
    const shown = weapon === 'flamethrower';
    this.hose.mesh.visible = shown;
    if (!shown) return;
    this.hose.follow(this.survivor);
  }

  private drawEnemy(run: Run, e: Enemy, a: number, t: number, turnK: number, moveK: number): void {
    // An Exploder that burst is gone: the blast is all that is left of it.
    if (e.burst) return;
    let v = this.visuals.get(e.id);
    if (!v) {
      v = { facing: e.facing, moving: 0, seen: 0 };
      this.visuals.set(e.id, v);
    }
    v.seen = this.stamp;
    v.facing = approachAngle(v.facing, e.facing, turnK);
    // Walk blend from the last step's displacement relative to the zombie's own speed.
    const stepSpeed = Math.hypot(e.x - e.prevX, e.z - e.prevZ) / (RUN.fixedDt * Math.max(0.1, enemySpeed(run, e)));
    v.moving += (clamp(e.alive ? stepSpeed : 0, 0, 1) - v.moving) * moveK;

    const x = e.prevX + (e.x - e.prevX) * a;
    const z = e.prevZ + (e.z - e.prevZ) * a;
    // Out of sight at night: not drawn at all, nor its shadow (Eren: "Onlar karanlık olsun").
    if (!this.night.sees(x, z)) return;
    const y = enemyRootY(e);
    const gy = groundHeightAt(x, z);
    const s = e.scale;
    _root.makeRotationY(v.facing).scale(_scale.set(s, s, s)).setPosition(x, gy + y, z);

    const stage = attackStage(e);
    const dying = enemyDying(e);
    const seed = seedOf(e.id);
    const melee = stage.attack === 'windup' || stage.attack === 'strike' ? stage.attack : 'none';
    if (e.kind === 'spitter') {
      spitterIn.phase = e.animPhase;
      spitterIn.moving = v.moving;
      spitterIn.attack = stage.attack === 'charge' || stage.attack === 'spit' ? stage.attack : 'none';
      spitterIn.attackT = stage.attackT;
      spitterIn.dying = dying;
      spitterIn.seed = seed;
      poseSpitter(this.spitterPose, t, spitterIn);
      this.spitters.add(_root, this.spitterPose, e.flash);
    } else if (e.kind === 'runner') {
      runnerIn.phase = e.animPhase;
      runnerIn.moving = v.moving;
      runnerIn.attack = melee;
      runnerIn.attackT = stage.attackT;
      runnerIn.dying = dying;
      runnerIn.seed = seed;
      poseRunner(this.runnerPose, t, runnerIn);
      if (runnerHidden(run, e)) {
        // A ghost: no contact shadow either, nothing on the ground gives it away.
        this.ghostRunners.add(_root, this.runnerPose, e.flash);
        return;
      }
      this.runners.add(_root, this.runnerPose, e.flash);
    } else if (e.kind === 'tank') {
      tankIn.phase = e.animPhase;
      tankIn.moving = v.moving;
      tankIn.attack = melee;
      tankIn.attackT = stage.attackT;
      tankIn.dying = dying;
      tankIn.seed = seed;
      poseTank(this.tankPose, t, tankIn);
      this.tanks.add(_root, this.tankPose, e.flash);
    } else if (e.kind === 'exploder') {
      exploderIn.phase = e.animPhase;
      exploderIn.moving = v.moving;
      exploderIn.fuse = exploderFuse(e, this.playerX, this.playerZ, CHARACTER_VIEW.exploderFuseRange);
      exploderIn.dying = dying;
      exploderIn.seed = seed;
      poseExploder(this.exploderPose, t, exploderIn);
      this.exploders.add(_root, this.exploderPose, e.flash);
    } else {
      walkerIn.phase = e.animPhase;
      walkerIn.moving = v.moving;
      walkerIn.attack = melee;
      walkerIn.attackT = stage.attackT;
      walkerIn.dying = dying;
      walkerIn.seed = seed;
      poseWalker(this.walkerPose, t, walkerIn);
      (e.kind === 'boss' ? this.bosses : this.walkers).add(_root, this.walkerPose, e.flash);
    }

    // Contact shadow: grows as the zombie surfaces, shrinks as the corpse sinks.
    const sunk = y < 0 ? clamp(1 + y / (1.2 * s), 0, 1) : 1;
    if (sunk > 0.05) this.blobs.add(x, z, e.radius * CHARACTER_VIEW.blobScale * sunk, gy);
  }
}


/**
 * True while a Runner is all but invisible: the stealth cheat is on (Y4) and
 * it is alive and on the run. Eren: "Koşarken saldırana kadar görünmez
 * olsun." From its pounce until it runs again it shows, and so does its fall.
 */
export function runnerHidden(run: Run, e: Enemy): boolean {
  return run.cheats.runnerStealth && e.kind === 'runner' && e.alive && e.state === 'chase';
}

/** A gun as the survivor rig shows it: the M4A1 with its drum is a look of its own (Z4). */
export type GunLook = 'pistol' | 'rifle' | 'rifleDrum' | 'shotgun' | 'sniper' | 'minigun' | 'rocket' | 'flamethrower';

function gunLook(gun: WeaponId, drum: boolean): GunLook {
  return gun === 'rifle' && drum ? 'rifleDrum' : gun;
}

/**
 * Which survivor rig is drawn: the gun in the hands, the gun put away (null
 * for none), whether the dual pistols are taken (X7) and whether the M4A1
 * has its drum (Z4), as one key: "hands|stowed|dual".
 */
export function survivorLook(weapon: WeaponId, stowed: WeaponId | null, dualPistols: boolean, drum = false): string {
  return `${gunLook(weapon, drum)}|${stowed ? gunLook(stowed, drum) : 'none'}|${dualPistols ? 'dual' : 'single'}`;
}

/**
 * Every rig `survivorLook` can name, built from the pistol rig: the rifle rig
 * is baked once, the drum and every other long gun swap only its hands (and
 * the flamethrower adds its pack), and every rig with a gun put away shares
 * all its other parts.
 */
function buildSurvivorRigs(pistolRig: RigDef): Map<string, RigDef> {
  const rifleRig = buildSurvivorRig('rifle');
  const inHands: Record<GunLook, RigDef> = {
    pistol: pistolRig,
    rifle: rifleRig,
    rifleDrum: withGunInHand(rifleRig, 'rifle', { drum: true }),
    shotgun: withGunInHand(rifleRig, 'shotgun'),
    sniper: withGunInHand(rifleRig, 'sniper'),
    minigun: withGunInHand(rifleRig, 'minigun'),
    rocket: withGunInHand(rifleRig, 'rocket'),
    flamethrower: withGunInHand(rifleRig, 'flamethrower'),
  };
  const guns: Record<GunLook, { gun: WeaponId; drum: boolean }> = {
    pistol: { gun: 'pistol', drum: false },
    rifle: { gun: 'rifle', drum: false },
    rifleDrum: { gun: 'rifle', drum: true },
    shotgun: { gun: 'shotgun', drum: false },
    sniper: { gun: 'sniper', drum: false },
    minigun: { gun: 'minigun', drum: false },
    rocket: { gun: 'rocket', drum: false },
    flamethrower: { gun: 'flamethrower', drum: false },
  };
  const out = new Map<string, RigDef>();
  for (const hands of Object.keys(inHands) as GunLook[]) {
    const { gun, drum } = guns[hands];
    for (const dual of [false, true]) {
      const base = dual ? withDualPistols(inHands[hands], gun) : inHands[hands];
      // The other slot's gun: a long gun goes on the back with the pistol out, the pistol into the holster otherwise.
      const stowable: GunLook[] = isLongGun(gun)
        ? ['pistol']
        : ['rifle', 'rifleDrum', 'shotgun', 'sniper', 'minigun', 'rocket', 'flamethrower'];
      out.set(survivorLook(gun, null, dual, drum), base);
      for (const other of stowable) {
        const o = guns[other];
        // The drum belongs to the M4A1 wherever it is: in the hands or on the back.
        if (o.gun === 'rifle' && gun === 'rifle') continue;
        const withDrum = drum || o.drum;
        out.set(survivorLook(gun, o.gun, dual, withDrum), stowGun(base, gun, o.gun, dual, { drum: withDrum }));
      }
    }
  }
  return out;
}
