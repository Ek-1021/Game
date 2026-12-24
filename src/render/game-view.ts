/**
 * Simulation → scene for the characters: the survivor (SoldierView), every
 * zombie (one SkinnedCrowd per model: two kinds of walker, spitters,
 * Runners, Tanks, Exploders, the boss), contact shadows and the warm light
 * carried around the survivor. An Exploder that burst leaves nothing to draw.
 *
 * The models are files, so the view starts empty and draws the characters
 * from the moment it is given them (`equip`).
 *
 * Positions blend between the last two fixed steps with ctx.alpha; headings
 * turn smoothly the short way round. Animation runs on simulation time, so
 * everything freezes while the game is paused or on the level-up cards.
 */
import { Color, Matrix4, PointLight, type Scene, Vector3 } from 'three';
import type { AppSystem, FrameContext } from '../app/app';
import { RUN } from '../config/balance';
import { PAL } from '../config/palette';
import { headingOf } from '../core/vec2';
import { dualPistolsInHands } from '../sim/attachments';
import { enemySpeed } from '../sim/enemy-sim';
import type { Enemy } from '../sim/entities';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { attachmentActive, ownedGuns } from '../sim/stats';
import { groundHeightAt } from './art/ground';
import { ghostPatch } from './art/material';
import { NightView } from './night-view';
import { approachAngle, attackStage, enemyDying, enemyRootY, exploderFuse } from './enemy-anim';
import { BlobShadows } from './fx/blob-shadows';
import { Cold } from './fx/cold';
import { FX } from './fx/fx-config';
import type { QualityLevel, QualityProfile } from './quality';
import { type Frame, frameOf } from './rig/gait';
import { poseSurvivor } from './rig/poses';
import { createPose, type Pose } from './rig/rig';
import {
  type ExploderPoseInput,
  exploderBeat,
  poseBoss,
  poseExploder,
  poseRunner,
  poseSpitter,
  poseTank,
  poseWalker,
  type RunnerPoseInput,
  type SpitterPoseInput,
  type TankPoseInput,
  type WalkerPoseInput,
} from './rig/zombie-poses';
import { actorMaterials, type ActorOptions, createActor } from './skin/actors';
import type { Cast, CastName } from './skin/cast';
import { DAY } from './daylight';
import { worldReflections } from './skin/reflections';
import { RIME } from './skin/rime';
import { createRigidMaterial } from './skin/skin-material';
import type { SkinnedCrowd } from './skin/skinned-crowd';
import { SoldierView } from './soldier-view';

/** Look of the character layer; tuned from screenshots. */
export const CHARACTER_VIEW = {
  /**
   * How many zombies may be in view for the full and for the middle model; more are drawn with the lightest one:
   * the more there are, the less each is looked at, and the triangles stay within what a phone can draw.
   */
  detailBodies: { high: [40, 130], medium: [0, 60], low: [0, 25] } as Record<QualityLevel, readonly [number, number]>,
  /** Going back to a finer model waits until this many fewer are in view, so the models do not flicker at the line. */
  detailSlack: 8,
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
  /** How far it is frozen over, 0..1. */
  frost: number;
  /** Its walk cycle, and an Exploder's fuse, as last drawn: a frozen one keeps them. */
  phase: number;
  fuse: number;
  /** Frame stamp of the last frame the zombie was seen (vanished ones are swept). */
  seen: number;
}

const _root = new Matrix4();
const _body = { flash: 0, shade: 0, heat: 0, frost: 0 };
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

/** One crowd and what it takes to pose it. */
interface Troop {
  crowd: SkinnedCrowd;
  pose: Pose;
  frame: Frame;
  /** Few and big: they cast real shadows wherever shadows are on, and are always drawn in full detail. */
  big: boolean;
  member: CastName;
  ghost: boolean;
}

/** Everything that is drawn from the character files. */
interface Actors {
  cast: Cast;
  soldier: SoldierView;
  soldierPose: Pose;
  walkerA: Troop;
  walkerB: Troop;
  spitters: Troop;
  runners: Troop;
  /** Runners under the stealth cheat while they run (Y4): the same model, drawn as ghosts. */
  ghostRunners: Troop;
  tanks: Troop;
  exploders: Troop;
  bosses: Troop;
  /** Every crowd, in drawing order; the ghosts last: see-through bodies are drawn over what stands behind them. */
  troops: Troop[];
}

export class GameView implements AppSystem {
  /** The characters' models, once they have loaded. */
  actors: Actors | null = null;
  readonly blobs: BlobShadows;
  /** The freeze of a crate: how cold it is now, and how frozen the most frozen zombie. */
  readonly cold = new Cold();
  /** Seconds the zombies' own clock has stood still in this run's freezes: they stay in the pose they were caught in. */
  private stoodStill = 0;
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
  /** The zombies' level of detail in the last frame. */
  private detail = 0;
  private lastSimTime = 0;
  private playerFacing = 0;
  private aim = 0;
  /** The left pistol's low ready ↔ aimed blend (X7). */
  private aimLeft = 0;
  /** The survivor's position this frame (Exploders pulse by their distance to it). */
  private playerX = 0;
  private playerZ = 0;
  private readonly flash = new Color(PAL.hitFlash).multiplyScalar(CHARACTER_VIEW.hitFlash);

  constructor(
    private readonly scene: Scene,
    private quality: QualityProfile,
  ) {
    const V = CHARACTER_VIEW;
    this.blobs = new BlobShadows(V.maxWalkers + V.maxSpitters + V.maxRunners + V.maxTanks + V.maxExploders + V.maxBosses + 1);
    const L = V.playerLight;
    this.light = new PointLight(PAL.playerLight, L.intensity, L.distance, L.decay);
    this.light.name = 'playerLight';
    scene.add(this.blobs.mesh, this.light);
  }

  /** Gives the view its characters; from now on they are drawn. */
  equip(cast: Cast): void {
    const V = CHARACTER_VIEW;
    const troop = (member: CastName, max: number, big = false, ghost = false): Troop => {
      const crowd = createActor(ghost ? `${member}-ghost` : member, cast[member], max, this.look(ghost));
      return { crowd, pose: createPose(crowd.rig), frame: frameOf(crowd.rig), big, member, ghost };
    };
    const body = createActor('soldier', cast.soldier, 1, this.look(false, true));
    const soldier = new SoldierView(body, cast.guns, this.gunMaterial(cast));
    const parts = {
      walkerA: troop('walkerA', V.maxWalkers),
      walkerB: troop('walkerB', V.maxWalkers),
      spitters: troop('spitter', V.maxSpitters),
      runners: troop('runner', V.maxRunners),
      tanks: troop('tank', V.maxTanks, true),
      exploders: troop('exploder', V.maxExploders),
      bosses: troop('boss', V.maxBosses, true),
      ghostRunners: troop('runner', V.maxRunners, false, true),
    };
    this.actors = { cast, soldier, soldierPose: createPose(soldier.rig), ...parts, troops: Object.values(parts) };
    this.scene.add(soldier, ...this.actors.troops.map((t) => t.crowd.mesh));
    this.applyQuality();
  }

  private look(ghost: boolean, shiny = false): ActorOptions {
    return {
      flash: this.flash,
      quality: this.quality.level,
      ...(shiny ? { reflections: worldReflections() } : {}),
      ...(ghost
        ? { transparent: true, depthWrite: false, patches: [ghostPatch(new Color(PAL.ghostRim), CHARACTER_VIEW.stealth)] }
        : {}),
    };
  }

  private gunMaterial(cast: Cast): ReturnType<typeof createRigidMaterial> {
    return createRigidMaterial({
      textures: cast.guns.textures,
      detail: this.quality.level === 'low' ? 'plain' : 'full',
      reflections: worldReflections(),
    });
  }

  /** Nothing is played before the characters can be seen. */
  holds(): boolean {
    return this.actors === null;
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
    this.cold.reset();
    this.stoodStill = 0;
    RIME.uRimeAny.value = 0;
  }

  onEvents(events: readonly RunEvent[]): void {
    for (const ev of events) {
      if (ev.type !== 'shot') continue;
      if (ev.hand === 'left') this.recoilLeft = 1;
      else this.recoil = 1;
    }
  }

  onQuality(profile: QualityProfile): void {
    const changed = profile.level !== this.quality.level;
    this.quality = profile;
    const a = this.actors;
    if (!a) return;
    if (changed) {
      a.soldier.body.setMaterials(actorMaterials(a.cast.soldier, this.look(false, true))(a.soldier.body.bones));
      a.soldier.setGunMaterial(this.gunMaterial(a.cast));
      for (const t of a.troops) t.crowd.setMaterials(actorMaterials(a.cast[t.member], this.look(t.ghost))(t.crowd.bones));
    }
    this.applyQuality();
  }

  private applyQuality(): void {
    const a = this.actors;
    if (!a) return;
    const { level, shadows } = this.quality;
    // Hundreds of zombies in the shadow pass only where the GPU can afford it;
    // blob shadows ground them everywhere. A ghost casts none.
    const crowdShadows = shadows && level === 'high';
    for (const t of a.troops) {
      t.crowd.setShadows(!t.ghost && (t.big ? shadows : crowdShadows));
    }
    a.soldier.setShadows(shadows);
    a.soldier.body.setLevel(level === 'low' ? 1 : 0);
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
    // At night only what the soldier sees is drawn, from where and the way he is drawn now.
    this.night.update(run, ctx.screen, this.playerX, this.playerZ, this.playerFacing);
    const troops = this.actors?.troops ?? [];
    for (const t of troops) t.crowd.begin();
    const turnK = 1 - Math.exp(-CHARACTER_VIEW.enemyTurnRate * dt);
    const moveK = 1 - Math.exp(-CHARACTER_VIEW.movingRate * dt);
    if (run.boosts.freeze > 0) this.stoodStill += dt;
    this.cold.update(run, dt, FX.freeze.growSec);
    RIME.uRimeAny.value = 0;
    for (const e of run.enemies) this.drawEnemy(run, e, a, t - this.stoodStill, dt, turnK, moveK);
    this.detail = this.detailFor(troops.reduce((n, t) => n + t.crowd.count, 0));
    for (const t of troops) {
      // The Tanks and the Giant are few and big: one level finer than the rest wherever the shadows are drawn.
      t.crowd.setLevel(t.big && this.quality.shadows ? Math.max(0, this.detail - 1) : this.detail);
      t.crowd.end();
    }
    this.blobs.end();

    for (const [id, v] of this.visuals) if (v.seen !== this.stamp) this.visuals.delete(id);
  }

  /** Which of their models the zombies are drawn with when `bodies` of them are in view: 0 the finest. */
  private detailFor(bodies: number): number {
    const [full, middle] = CHARACTER_VIEW.detailBodies[this.quality.level];
    const at = (n: number): number => (n <= full ? 0 : n <= middle ? 1 : 2);
    const now = at(bodies);
    return now < this.detail ? Math.min(this.detail, at(bodies + CHARACTER_VIEW.detailSlack)) : now;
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
    const actors = this.actors;
    const gy = groundHeightAt(x, z);
    this.playerX = x;
    this.playerZ = z;
    const L = V.playerLight;
    this.light.position.set(x, gy + L.height, z);
    this.light.intensity = L.intensity * (1 - DAY.uDay.value);
    this.blobs.add(x, z, V.playerBlobRadius, gy);
    if (!actors) return;
    // The left pistol points where it aims; idle, it follows the right one.
    const leftRel = p.offhand.aiming
      ? clamp(wrap(headingOf(p.offhand.aimX, p.offhand.aimZ) - this.playerFacing), -V.maxAimTwist, V.maxAimTwist)
      : aimRel;
    poseSurvivor(actors.soldierPose, t, {
      phase: p.animPhase,
      moveSpeed: speed,
      moveAngleRel: moveRel,
      aimAngleRel: aimRel,
      aim: this.aim,
      recoil: this.recoil,
      weapon,
      ...(dual ? { offhand: { aimAngleRel: leftRel, aim: this.aimLeft, recoil: this.recoilLeft } } : {}),
    });
    actors.soldier.carry({
      weapon,
      stowed: ownedGuns(p.levels).find((g) => g !== weapon) ?? null,
      dual: p.attachments.dualPistols,
      drum: attachmentActive('militaryDrum', p.levels, p.attachments),
    });
    actors.soldier.draw(_root.makeRotationY(this.playerFacing).setPosition(x, gy, z), actors.soldierPose);
  }

  private drawEnemy(run: Run, e: Enemy, a: number, t: number, dt: number, turnK: number, moveK: number): void {
    // An Exploder that burst is gone: the blast is all that is left of it.
    const actors = this.actors;
    if (e.burst || !actors) return;
    let v = this.visuals.get(e.id);
    if (!v) {
      v = { facing: e.facing, moving: 0, frost: 0, phase: e.animPhase, fuse: 0, seen: 0 };
      this.visuals.set(e.id, v);
    }
    v.seen = this.stamp;
    // Caught in the ice: every part of the pose stays as it was drawn last. One still rising comes up first.
    const caught = run.boosts.freeze > 0 && e.alive && e.emerge <= 0;
    const F = FX.freeze;
    if (caught) v.frost = Math.min(this.cold.value, v.frost + dt / F.growSec);
    else v.frost = Math.max(0, v.frost - dt * (e.alive ? 2 / F.thawSec : F.corpseThaw));
    if (!caught) {
      v.facing = approachAngle(v.facing, e.facing, turnK);
      // Walk blend from the last step's displacement relative to the zombie's own speed.
      const stepSpeed = Math.hypot(e.x - e.prevX, e.z - e.prevZ) / (RUN.fixedDt * Math.max(0.1, enemySpeed(run, e)));
      v.moving += (clamp(e.alive ? stepSpeed : 0, 0, 1) - v.moving) * moveK;
      v.phase = e.animPhase;
      if (e.kind === 'exploder') v.fuse = exploderFuse(e, this.playerX, this.playerZ, CHARACTER_VIEW.exploderFuseRange);
    }

    const x = e.prevX + (e.x - e.prevX) * a;
    const z = e.prevZ + (e.z - e.prevZ) * a;
    // Out of sight at night: not drawn at all, nor its shadow (Eren: "Onlar karanlık olsun").
    if (!this.night.sees(x, z)) return;
    const y = enemyRootY(e);
    const gy = groundHeightAt(x, z);
    const s = e.scale;
    // Just before the ice gives way the bodies strain against it.
    const strain = caught ? F.shiver * clamp(1 - run.boosts.freeze / F.shiverSec, 0, 1) : 0;
    const shake = strain > 0 ? Math.sin(run.time * 61 + e.id * 2.4) * strain : 0;
    _root.makeRotationY(v.facing + shake).scale(_scale.set(s, s, s)).setPosition(x + shake, gy + y, z);

    const stage = attackStage(e);
    const dying = enemyDying(e);
    const seed = seedOf(e.id);
    const melee = stage.attack === 'windup' || stage.attack === 'strike' ? stage.attack : 'none';
    _body.flash = e.flash;
    _body.shade = seed * 2 - 1;
    _body.heat = 0;
    _body.frost = v.frost;
    if (v.frost > RIME.uRimeAny.value) RIME.uRimeAny.value = v.frost;
    if (e.kind === 'spitter') {
      spitterIn.phase = v.phase;
      spitterIn.moving = v.moving;
      spitterIn.attack = stage.attack === 'charge' || stage.attack === 'spit' ? stage.attack : 'none';
      spitterIn.attackT = stage.attackT;
      spitterIn.dying = dying;
      spitterIn.seed = seed;
      const k = actors.spitters;
      poseSpitter(k.pose, t, spitterIn, k.frame);
      _body.heat = spitterIn.attack === 'charge' ? stage.attackT : 0;
      k.crowd.add(_root, k.pose, _body);
    } else if (e.kind === 'runner') {
      runnerIn.phase = v.phase;
      runnerIn.moving = v.moving;
      runnerIn.attack = melee;
      runnerIn.attackT = stage.attackT;
      runnerIn.dying = dying;
      runnerIn.seed = seed;
      const hidden = runnerHidden(run, e);
      const k = hidden ? actors.ghostRunners : actors.runners;
      poseRunner(k.pose, t, runnerIn, k.frame);
      k.crowd.add(_root, k.pose, _body);
      // A ghost: no contact shadow either, nothing on the ground gives it away.
      if (hidden) return;
    } else if (e.kind === 'tank') {
      tankIn.phase = v.phase;
      tankIn.moving = v.moving;
      tankIn.attack = melee;
      tankIn.attackT = stage.attackT;
      tankIn.dying = dying;
      tankIn.seed = seed;
      const k = actors.tanks;
      poseTank(k.pose, t, tankIn, k.frame);
      k.crowd.add(_root, k.pose, _body);
    } else if (e.kind === 'exploder') {
      exploderIn.phase = v.phase;
      exploderIn.moving = v.moving;
      exploderIn.fuse = v.fuse;
      exploderIn.dying = dying;
      exploderIn.seed = seed;
      const k = actors.exploders;
      poseExploder(k.pose, t, exploderIn, k.frame);
      // Its boils flare with every beat, the more the nearer it is.
      _body.heat = exploderBeat(t, exploderIn.fuse, seed) * (0.25 + 0.75 * exploderIn.fuse);
      k.crowd.add(_root, k.pose, _body);
    } else {
      walkerIn.phase = v.phase;
      walkerIn.moving = v.moving;
      walkerIn.attack = melee;
      walkerIn.attackT = stage.attackT;
      walkerIn.dying = dying;
      walkerIn.seed = seed;
      if (e.kind === 'boss') {
        const k = actors.bosses;
        poseBoss(k.pose, t, walkerIn, k.frame);
        k.crowd.add(_root, k.pose, _body);
      } else {
        const k = e.id % 2 === 0 ? actors.walkerA : actors.walkerB;
        poseWalker(k.pose, t, walkerIn, k.frame);
        k.crowd.add(_root, k.pose, _body);
      }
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
