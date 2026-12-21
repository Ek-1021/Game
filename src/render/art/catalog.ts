/**
 * Every inspectable model, by name, for lab.html?model=<name>. Builders
 * return a fresh Object3D standing on y = 0, facing +Z.
 */
import { Mesh, type Object3D } from 'three';
import { BOSS, LOOT_KINDS, type LootKind, PLAYER, SIM, SPITTER, WALKER, WEAPONS, type WeaponId } from '../../config/balance';
import { PAL } from '../../config/palette';
import { Rng } from '../../core/rng';
import { poseSpitter, poseSurvivor, poseWalker } from '../rig/poses';
import { createPose, type RigDef } from '../rig/rig';
import { RigView } from '../rig/rig-view';
import { bakeAO } from './ao';
import { buildingGallery, chunkGallery, PROP_CATEGORIES, propGallery } from './city-catalog';
import { chamferBox, extrudeProfile, glow, hull, jitter, lathe, merge, place, prism, taperBox } from './geo';
import { createFlatMaterial } from './material';
import { buildCrate, buildLoot } from './models/crate';
import { buildGlock, type GunDetail } from './models/glock';
import { GUN_MODELS, gunPicture, type GunLookOptions } from './models/guns';
import { buildSpitterRig } from './models/spitter';
import { buildSurvivorRig } from './models/survivor';
import { buildWalkerRig } from './models/walker';
import { HoseView } from '../hose-view';

export interface CatalogModel {
  object: Object3D;
  /** Advance the animation to time `t` (seconds since the model was built). */
  update?(t: number): void;
}

export interface CatalogEntry {
  /** `anim` is one of `anims` (the first when the URL names none). */
  build(anim: string): CatalogModel;
  note: string;
  anims?: readonly string[];
  /** Close-up camera pitch (degrees); large layouts read better from higher up. */
  pitchDeg?: number;
}

const still = (object: Object3D): CatalogModel => ({ object });

/** Toolkit swatch: one of each primitive under the game's light, AO baked. */
function toolkitSample(): Object3D {
  const rng = new Rng(11);
  const rockPts: [number, number, number][] = [];
  for (let i = 0; i < 12; i++) rockPts.push([rng.range(-0.35, 0.35), rng.range(0, 0.4), rng.range(-0.3, 0.3)]);
  const parts = [
    place(chamferBox(3.2, 0.2, 1.6, 0.05, PAL.concrete), { pos: [0, 0.1, 0] }),
    place(taperBox(0.3, 0.3, 0.46, 0.46, 1.4, 0.04, PAL.brick), { pos: [-1.2, 0.9, 0] }),
    place(lathe([[0, 0], [0.22, 0.02], [0.3, 0.25], [0.16, 0.55], [0.2, 0.7], [0, 0.7]], 9, PAL.rust), {
      pos: [-0.45, 0.2, 0.2],
    }),
    place(prism(6, 0.18, 0.24, 0.9, PAL.metal), { pos: [0.25, 0.65, -0.3] }),
    place(
      extrudeProfile([[0, 0], [0.7, 0], [0.7, 0.16], [0.16, 0.16], [0.16, 0.6], [0, 0.6]], 0.3, 0.03, PAL.awningTeal),
      { pos: [0.6, 0.2, 0.25], rot: [0, -0.4, 0] },
    ),
    place(jitter(hull(rockPts, PAL.rubble), 0.03, rng), { pos: [1.25, 0.2, -0.2] }),
    glow(place(prism(8, 0.07, 0.07, 0.14, PAL.acid), { pos: [0.25, 1.17, -0.3] }), 1),
  ];
  const geo = merge(parts);
  bakeAO(geo, { samples: 32, distance: 0.6, groundY: 0 });
  const mesh = new Mesh(geo, createFlatMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function gun(detail: GunDetail): () => CatalogModel {
  return () => {
    const mesh = new Mesh(place(buildGlock(detail), { pos: [0, 0.12, 0] }), createFlatMaterial({ roughness: 0.55 }));
    mesh.castShadow = true;
    return still(mesh);
  };
}

/** A long gun lying flat above the ground: the M4A1 (with its drum when `opts.drum`) or the shotgun. */
function longGun(id: Exclude<WeaponId, 'pistol'>, detail: GunDetail, opts: GunLookOptions = {}): () => CatalogModel {
  return () => {
    const mesh = new Mesh(place(GUN_MODELS[id].build(detail, opts), { pos: [0, 0.2, 0] }), createFlatMaterial({ roughness: 0.6 }));
    mesh.castShadow = true;
    return still(mesh);
  };
}

// ── survivor ──────────────────────────────────────────────────────────────
interface SurvivorAnim {
  speed: number;
  /** Movement direction relative to facing. */
  move: number;
  aim: number;
  fire: boolean;
}
const SURVIVOR_ANIMS: Record<string, SurvivorAnim> = {
  idle: { speed: 0, move: 0, aim: 0, fire: false },
  aim: { speed: 0, move: 0, aim: 1, fire: true },
  run: { speed: PLAYER.moveSpeed, move: 0, aim: 0, fire: false },
  'run-aim': { speed: PLAYER.moveSpeed, move: 0, aim: 1, fire: true },
  strafe: { speed: PLAYER.moveSpeed, move: Math.PI / 2, aim: 1, fire: true },
  back: { speed: PLAYER.moveSpeed, move: Math.PI, aim: 1, fire: true },
};

const survivor = (weapon: WeaponId, stowed: WeaponId | null = null, look: GunLookOptions = {}) => (anim: string): CatalogModel => {
  const a = SURVIVOR_ANIMS[anim] ?? SURVIVOR_ANIMS.idle!;
  const rig = buildSurvivorRig(weapon, stowed, false, look);
  const view = new RigView(rig, createFlatMaterial());
  // The flamethrower's hose from the pack to the wand (beta 1.2), as the game draws it.
  const hose = weapon === 'flamethrower' ? new HoseView() : null;
  if (hose) {
    hose.mesh.visible = true;
    view.add(hose.mesh);
  }
  const pose = createPose(rig);
  const shotEvery = 1 / WEAPONS[weapon].fireRate;
  const update = (t: number): void => {
    const sinceShot = t % shotEvery;
    poseSurvivor(pose, t, {
      phase: (t * a.speed) / SIM.playerStride,
      moveSpeed: a.speed,
      moveAngleRel: a.move,
      aimAngleRel: 0,
      aim: a.aim,
      recoil: a.fire ? Math.exp(-14 * sinceShot) : 0,
      weapon,
    });
    view.apply(pose);
    hose?.follow(view);
  };
  update(0);
  return { object: view, update };
};

// ── zombies ───────────────────────────────────────────────────────────────
/** Lab-only timing for the looping demo animations (the game uses sim state). */
const DEMO = { fallSec: 0.9, deathLoopSec: 2.4, chaseSec: 0.8, idleSec: 0.9 } as const;

/** Where a looping attack demo is: chasing (stage 0), winding up (1), striking / spitting (2). */
function attackPhase(t: number, windup: number, recover: number): { stage: 0 | 1 | 2; k: number } {
  const loop = DEMO.chaseSec + windup + recover + DEMO.idleSec;
  const u = t % loop;
  if (u < DEMO.chaseSec) return { stage: 0, k: 0 };
  if (u < DEMO.chaseSec + windup) return { stage: 1, k: (u - DEMO.chaseSec) / windup };
  return { stage: 2, k: Math.min(1, (u - DEMO.chaseSec - windup) / recover) };
}
const NO_ATTACK = { stage: 0, k: 0 } as const;

function rigModel(rig: RigDef, scale: number, pose: (out: Float32Array, t: number) => void): CatalogModel {
  const view = new RigView(rig, createFlatMaterial());
  view.scale.setScalar(scale);
  const out = createPose(rig);
  const update = (t: number): void => {
    pose(out, t);
    view.apply(out);
  };
  update(0);
  return { object: view, update };
}

function walker(scale: number, speed: number, stride: number) {
  return (anim: string): CatalogModel =>
    rigModel(buildWalkerRig(), scale, (out, t) => {
      const a = anim === 'attack' ? attackPhase(t, WALKER.windup, SIM.meleeRecoverSec) : NO_ATTACK;
      const walking = anim === 'walk' || (anim === 'attack' && a.stage === 0);
      poseWalker(out, t, {
        phase: walking ? (t * speed) / stride : 0,
        moving: walking ? 1 : 0,
        attack: a.stage === 1 ? 'windup' : a.stage === 2 ? 'strike' : 'none',
        attackT: a.k,
        dying: anim === 'death' ? Math.min(1, (t % DEMO.deathLoopSec) / DEMO.fallSec) : 0,
        seed: 0.3,
      });
    });
}

function spitter(anim: string): CatalogModel {
  return rigModel(buildSpitterRig(), 1, (out, t) => {
    const a = anim === 'spit' ? attackPhase(t, SPITTER.windup, SIM.spitRecoverSec) : NO_ATTACK;
    poseSpitter(out, t, {
      phase: anim === 'walk' ? (t * SPITTER.speed) / SIM.walkerStride : 0,
      moving: anim === 'walk' ? 1 : 0,
      attack: a.stage === 1 ? 'charge' : a.stage === 2 ? 'spit' : 'none',
      attackT: a.k,
      dying: anim === 'death' ? Math.min(1, (t % DEMO.deathLoopSec) / DEMO.fallSec) : 0,
      seed: 0.7,
    });
  });
}

export const CATALOG: Record<string, CatalogEntry> = {
  survivor: { build: survivor('pistol'), note: 'Hayatta kalan — oyuncu karakteri', anims: Object.keys(SURVIVOR_ANIMS) },
  'survivor-rifle': {
    build: survivor('rifle', 'pistol'),
    note: 'Hayatta kalan — M4A1 omuzda, Glock bacaktaki kılıfta (U8)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-pistol-rifle-back': {
    build: survivor('pistol', 'rifle'),
    note: 'Hayatta kalan — Glock elde, M4A1 sırtta (U8)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-shotgun': {
    build: survivor('shotgun', 'pistol'),
    note: 'Hayatta kalan — Combat Shotgun omuzda, Glock kılıfta (beta 1.0)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-pistol-shotgun-back': {
    build: survivor('pistol', 'shotgun'),
    note: 'Hayatta kalan — Glock elde, pompalı sırtta (beta 1.0)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-sniper': {
    build: survivor('sniper', 'pistol'),
    note: 'Hayatta kalan — Sniper Rifle omuzda, Glock kılıfta (beta 1.2)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-minigun': {
    build: survivor('minigun', 'pistol'),
    note: 'Hayatta kalan — Minigun göğüs önünde, iki elde (beta 1.2)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-rocket': {
    build: survivor('rocket', 'pistol'),
    note: 'Hayatta kalan — Roketatar sağ omzun üstünde (beta 1.2)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-flamethrower': {
    build: survivor('flamethrower', 'pistol'),
    note: 'Hayatta kalan — alev makinesi: tüpler sırtta, hortum, alev çubuğu iki elde (beta 1.2)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  'survivor-rifle-drum': {
    build: survivor('rifle', 'pistol', { drum: true }),
    note: 'Hayatta kalan — askerî tamburlu M4A1 omuzda (beta 1.0)',
    anims: Object.keys(SURVIVOR_ANIMS),
  },
  walker: {
    build: walker(1, WALKER.speed, SIM.walkerStride),
    note: 'Yürüyen — sıradan zombi',
    anims: ['walk', 'idle', 'attack', 'death'],
  },
  spitter: { build: spitter, note: 'Tükürgen — asit tüküren zombi', anims: ['walk', 'idle', 'spit', 'death'] },
  boss: {
    build: walker(BOSS.scale, BOSS.speed, SIM.bossStride),
    note: 'Dev — Yürüyen × 2,6',
    anims: ['walk', 'idle', 'attack', 'death'],
  },
  glock: { build: gun('hero'), note: 'GLOCK 17 Gen5 — kart / yakın çekim detayı' },
  'glock-game': { build: gun('game'), note: 'GLOCK 17 Gen5 — oyun içi detay' },
  m4a1: { build: longGun('rifle', 'hero'), note: 'M4A1 Carbine — kart / yakın çekim detayı' },
  'm4a1-game': { build: longGun('rifle', 'game'), note: 'M4A1 Carbine — oyun içi detay' },
  'm4a1-drum': { build: longGun('rifle', 'hero', { drum: true }), note: 'M4A1 askerî tamburla — kart / yakın çekim (beta 1.0)' },
  shotgun: { build: longGun('shotgun', 'hero'), note: 'Combat Shotgun — kart / yakın çekim detayı (beta 1.0)' },
  'shotgun-game': { build: longGun('shotgun', 'game'), note: 'Combat Shotgun — oyun içi detay (beta 1.0)' },
  sniper: { build: longGun('sniper', 'hero'), note: 'Sniper Rifle — kart / yakın çekim detayı (beta 1.2)' },
  'sniper-game': { build: longGun('sniper', 'game'), note: 'Sniper Rifle — oyun içi detay (beta 1.2)' },
  minigun: { build: longGun('minigun', 'hero'), note: 'Minigun — kart / yakın çekim detayı (beta 1.2)' },
  'minigun-game': { build: longGun('minigun', 'game'), note: 'Minigun — oyun içi detay (beta 1.2)' },
  rocket: { build: longGun('rocket', 'hero'), note: 'Roketatar — kart / yakın çekim detayı (beta 1.2)' },
  'rocket-game': { build: longGun('rocket', 'game'), note: 'Roketatar — oyun içi detay (beta 1.2)' },
  flamethrower: {
    build: () => {
      const mesh = new Mesh(place(gunPicture('flamethrower'), { pos: [0, 0.5, 0] }), createFlatMaterial({ roughness: 0.7 }));
      mesh.castShadow = true;
      return still(mesh);
    },
    note: 'Alev makinesi — tüpler, hortum ve alev çubuğu, kart resmi (beta 1.2)',
  },
  'flamethrower-game': { build: longGun('flamethrower', 'game'), note: 'Alev makinesi çubuğu — oyun içi detay (beta 1.2)' },
  crate: { build: () => still(new Mesh(buildCrate(), createFlatMaterial())), note: 'İkmal sandığı — zeytin yeşili askerî sandık, sarı yıldız' },
  loot: {
    build: (anim) => still(new Mesh(buildLoot((LOOT_KINDS as readonly string[]).includes(anim) ? (anim as LootKind) : 'heal'), createFlatMaterial())),
    note: 'Sandık ganimeti — sağlık çantası, XP, cephane kutusu, bantlı şarjörler',
    anims: LOOT_KINDS,
  },
  toolkit: {
    build: () => still(toolkitSample()),
    note: 'Araç seti örneği: pahlı kutu, incelen kutu, torna, prizma, profil, kaya',
  },
  props: {
    build: (anim) => still(propGallery(anim)),
    note: 'Şehir eşyaları — kategori başına her tür ve varyant (AO pişmiş)',
    anims: Object.keys(PROP_CATEGORIES),
    pitchDeg: 40,
  },
  buildings: {
    build: (anim) => still(buildingGallery(anim)),
    note: 'Binalar — her stil az, yarı ve çok yıkılmış hâlde',
    anims: ['shop', 'apartment', 'tower'],
    pitchDeg: 24,
  },
  chunk: {
    build: (anim) => still(chunkGallery(anim)),
    note: 'Şehir bloğu — oyundaki gibi kurulmuş tam parça (tohum 7)',
    anims: ['buildings', 'park', 'plaza', 'parking', 'rubble'],
    pitchDeg: 50,
  },
};
