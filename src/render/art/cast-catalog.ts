/** The characters in the model lab: each one moving as in the game, or all of them side by side. */
import { Color, Group, Matrix4, Mesh, Vector3 } from 'three';
import { BOSS, EXPLODER, LOOT_KINDS, type LootKind, PLAYER, RUNNER, SIM, SPITTER, TANK, WALKER, WEAPON_IDS, type WeaponId, WEAPONS } from '../../config/balance';
import { PAL } from '../../config/palette';
import { type Frame, frameOf } from '../rig/gait';
import { poseSurvivor } from '../rig/poses';
import { createPose, type Pose } from '../rig/rig';
import { poseBoss, poseExploder, poseRunner, poseSpitter, poseTank, poseWalker, exploderBeat } from '../rig/zombie-poses';
import { createActor } from '../skin/actors';
import { type Cast, type CastName, loadCast } from '../skin/cast';
import { nightReflections } from '../skin/reflections';
import { createRigidMaterial } from '../skin/skin-material';
import { type Loadout, SoldierView } from '../soldier-view';
import type { CatalogEntry, CatalogModel } from './catalog';
import type { RackItem } from './models/gun-rack';
import { gunAsLoot, type SupplyItem } from './models/supply-rack';

const DEMO = { fallSec: 0.9, deathLoopSec: 2.4, chaseSec: 0.8, idleSec: 0.9 } as const;

/** Where a looping attack demo is: chasing, winding up, striking. */
function attackPhase(t: number, windup: number, recover: number): { stage: 0 | 1 | 2; k: number } {
  const loop = DEMO.chaseSec + windup + recover + DEMO.idleSec;
  const u = t % loop;
  if (u < DEMO.chaseSec) return { stage: 0, k: 0 };
  if (u < DEMO.chaseSec + windup) return { stage: 1, k: (u - DEMO.chaseSec) / windup };
  return { stage: 2, k: Math.min(1, (u - DEMO.chaseSec - windup) / recover) };
}

export const ZOMBIE_ANIMS = ['walk', 'idle', 'attack', 'death'] as const;
export type ZombieName = Exclude<CastName, 'soldier'>;

const KIND = {
  walkerA: { def: WALKER, stride: SIM.walkerStride, recover: SIM.meleeRecoverSec },
  walkerB: { def: WALKER, stride: SIM.walkerStride, recover: SIM.meleeRecoverSec },
  spitter: { def: SPITTER, stride: SIM.walkerStride, recover: SIM.spitRecoverSec },
  runner: { def: RUNNER, stride: SIM.runnerStride, recover: SIM.meleeRecoverSec },
  tank: { def: TANK, stride: SIM.tankStride, recover: SIM.tankRecoverSec },
  exploder: { def: EXPLODER, stride: SIM.exploderStride, recover: SIM.meleeRecoverSec },
  boss: { def: BOSS, stride: SIM.bossStride, recover: SIM.meleeRecoverSec },
} as const;

/** One zombie's pose in a looping demo at time `t`; returns how hot its glow is. */
export function demoPose(name: ZombieName, anim: string, out: Pose, t: number, frame: Frame, seed: number): number {
  const { def, stride, recover } = KIND[name];
  const a = anim === 'attack' && name !== 'exploder' ? attackPhase(t, def.windup, recover) : { stage: 0 as const, k: 0 };
  const walking = anim === 'walk' || (anim === 'attack' && a.stage === 0);
  const base = {
    phase: walking ? (t * def.speed) / stride + seed : seed,
    moving: walking ? 1 : 0,
    attackT: a.k,
    dying: anim === 'death' ? Math.min(1, (t % DEMO.deathLoopSec) / DEMO.fallSec) : 0,
    seed,
  };
  const attack = a.stage === 1 ? 'windup' : a.stage === 2 ? 'strike' : 'none';
  switch (name) {
    case 'spitter':
      poseSpitter(out, t, { ...base, attack: a.stage === 1 ? 'charge' : a.stage === 2 ? 'spit' : 'none' }, frame);
      return a.stage === 1 ? a.k : 0;
    case 'runner':
      poseRunner(out, t, { ...base, attack }, frame);
      return 0;
    case 'tank':
      poseTank(out, t, { ...base, attack }, frame);
      return 0;
    case 'exploder': {
      const fuse = anim === 'attack' ? Math.min(1, (t % 3) / 2.4) : 0;
      poseExploder(out, t, { ...base, moving: anim === 'attack' ? 1 : base.moving, fuse }, frame);
      return exploderBeat(t, fuse, seed) * (0.3 + 0.7 * fuse);
    }
    case 'boss':
      poseBoss(out, t, { ...base, attack }, frame);
      return 0;
    default:
      poseWalker(out, t, { ...base, attack }, frame);
      return 0;
  }
}

export const scaleOf = (name: ZombieName): number => KIND[name].def.scale;

export function zombieModel(cast: Cast, name: ZombieName, anim: string, seed = 0.3): CatalogModel {
  const flash = new Color(PAL.hitFlash);
  const crowd = createActor(name, cast[name], 1, { flash, quality: 'high' });
  crowd.setShadows(true);
  const object = new Group();
  object.add(crowd.mesh);
  const frame = frameOf(crowd.rig);
  const pose = createPose(crowd.rig);
  const s = scaleOf(name);
  const root = new Matrix4();
  const turn = new Matrix4();
  const size = new Vector3(s, s, s);
  const update = (t: number): void => {
    const heat = demoPose(name, anim, pose, t, frame, seed);
    // The bones carry the body's place in the world, so the turntable's turn goes into the root.
    turn.makeRotationY(object.rotation.y);
    object.updateMatrix();
    root.copy(turn).setPosition(object.position).scale(size);
    crowd.begin();
    crowd.add(root, pose, { flash: 0, shade: 0, heat });
    crowd.end();
  };
  crowd.mesh.onBeforeRender = () => undefined;
  object.matrixAutoUpdate = false;
  update(0);
  return { object, update, bounds: { height: s * 1.9, radius: s * 0.42 } };
}

const one = (name: ZombieName, note: string): CatalogEntry => ({
  build: async (anim) => zombieModel(await loadCast({ only: [name] }), name, anim),
  note,
  anims: ZOMBIE_ANIMS,
});

interface SurvivorAnim {
  speed: number;
  /** Movement direction relative to facing. */
  move: number;
  aim: number;
  /** Where he aims, relative to facing. */
  aimAt?: number;
  fire: boolean;
}
const SURVIVOR_ANIMS: Record<string, SurvivorAnim> = {
  idle: { speed: 0, move: 0, aim: 0, fire: false },
  aim: { speed: 0, move: 0, aim: 1, fire: true },
  run: { speed: PLAYER.moveSpeed, move: 0, aim: 0, fire: false },
  'run-aim': { speed: PLAYER.moveSpeed, move: 0, aim: 1, fire: true },
  strafe: { speed: PLAYER.moveSpeed, move: Math.PI / 2, aim: 1, fire: true },
  back: { speed: PLAYER.moveSpeed, move: Math.PI, aim: 1, fire: true },
  twist: { speed: PLAYER.moveSpeed, move: 0, aim: 1, aimAt: 1, fire: true },
};

const gunMaterial = (cast: Cast): ReturnType<typeof createRigidMaterial> =>
  createRigidMaterial({ textures: cast.guns.textures, detail: 'full', reflections: nightReflections() });

export function survivorModel(cast: Cast, load: Loadout, anim: string): CatalogModel {
  const a = SURVIVOR_ANIMS[anim] ?? SURVIVOR_ANIMS.idle!;
  const body = createActor('soldier', cast.soldier, 1, { flash: new Color(PAL.hitFlash), quality: 'high', reflections: nightReflections() });
  const view = new SoldierView(body, cast.guns, gunMaterial(cast));
  view.setShadows(true);
  view.carry(load);
  const object = new Group();
  object.add(view);
  object.matrixAutoUpdate = false;
  const pose = createPose(view.rig);
  const shotEvery = 1 / WEAPONS[load.weapon].fireRate;
  const root = new Matrix4();
  const update = (t: number): void => {
    const recoil = a.fire ? Math.exp(-14 * (t % shotEvery)) : 0;
    const aim = { aimAngleRel: a.aimAt ?? 0, aim: a.aim, recoil };
    poseSurvivor(pose, t, {
      phase: (t * a.speed) / SIM.playerStride,
      moveSpeed: a.speed,
      moveAngleRel: a.move,
      ...aim,
      weapon: load.weapon,
      ...(load.dual ? { offhand: { ...aim, aimAngleRel: aim.aimAngleRel + 0.5 } } : {}),
    });
    view.draw(root.makeRotationY(object.rotation.y).setPosition(object.position), pose);
  };
  update(0);
  return { object, update, bounds: { height: 1.84, radius: 0.42 } };
}

const soldier = (note: string, load: Partial<Loadout>): CatalogEntry => ({
  build: async (anim) =>
    survivorModel(await loadCast({ only: ['soldier'] }), { weapon: 'pistol', stowed: null, dual: false, drum: false, ...load }, anim),
  note,
  anims: Object.keys(SURVIVOR_ANIMS),
});

const gun = (item: RackItem, note: string): CatalogEntry => ({
  build: async () => {
    const cast = await loadCast({ only: ['soldier'] });
    const geometry = cast.guns.gun(item);
    geometry.computeBoundingBox();
    const mesh = new Mesh(geometry, gunMaterial(cast));
    mesh.position.y = 0.1 - geometry.boundingBox!.min.y;
    mesh.castShadow = true;
    return { object: mesh };
  },
  note,
});

const supplyMesh = (cast: Cast, item: SupplyItem): Mesh => {
  const mesh = new Mesh(cast.supply.model(item), createRigidMaterial({ textures: cast.supply.textures, detail: 'full', reflections: nightReflections() }));
  mesh.castShadow = true;
  return mesh;
};

/** A piece of loot as it comes out of the crate, standing on the ground; `gun:<name>` is one of the guns. */
async function lootModel(anim: string): Promise<CatalogModel> {
  const cast = await loadCast({ only: ['soldier'] });
  if (anim.startsWith('gun:')) {
    const mesh = new Mesh(cast.guns.gun(anim.slice(4) as WeaponId), gunMaterial(cast));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(gunAsLoot(mesh.geometry));
    mesh.castShadow = true;
    return { object: new Group().add(mesh) };
  }
  return { object: supplyMesh(cast, anim as Exclude<LootKind, 'gun'>) };
}

export const CAST_CATALOG: Record<string, CatalogEntry> = {
  crate: { build: async () => ({ object: supplyMesh(await loadCast({ only: ['soldier'] }), 'crate') }), note: 'İkmal sandığı — zeytin yeşili askerî sandık, sarı yıldız' },
  loot: {
    build: lootModel,
    note: 'Sandık ganimeti — sağlık çantası, cephane kutusu, bantlı şarjörler, ışık çubukları, mıknatıs, donduran tüp, rütbe, silah',
    anims: [...LOOT_KINDS.filter((k) => k !== 'gun'), ...WEAPON_IDS.map((w) => `gun:${w}`)],
  },
  survivor: soldier('Asker — tabancayla', {}),
  'survivor-dual': soldier('Asker — çift tabanca', { dual: true }),
  'survivor-rifle': soldier('Asker — M4A1 omuzda, tabanca kılıfta', { weapon: 'rifle', stowed: 'pistol' }),
  'survivor-rifle-drum': soldier('Asker — askerî tamburlu M4A1', { weapon: 'rifle', stowed: 'pistol', drum: true }),
  'survivor-shotgun': soldier('Asker — pompalı', { weapon: 'shotgun', stowed: 'pistol' }),
  'survivor-sniper': soldier('Asker — keskin nişancı tüfeği', { weapon: 'sniper', stowed: 'pistol' }),
  'survivor-minigun': soldier('Asker — minigun', { weapon: 'minigun', stowed: 'pistol' }),
  'survivor-rocket': soldier('Asker — roketatar', { weapon: 'rocket', stowed: 'pistol' }),
  'survivor-flamethrower': soldier('Asker — alev silahı, tüpleri sırtında', { weapon: 'flamethrower', stowed: 'pistol' }),
  'survivor-rifle-back': soldier('Asker — M4A1 sırtta', { stowed: 'rifle' }),
  'survivor-shotgun-back': soldier('Asker — pompalı sırtta', { stowed: 'shotgun' }),
  'survivor-sniper-back': soldier('Asker — keskin nişancı sırtta', { stowed: 'sniper' }),
  'survivor-minigun-back': soldier('Asker — minigun sırtta', { stowed: 'minigun' }),
  'survivor-rocket-back': soldier('Asker — roketatar sırtta', { stowed: 'rocket' }),
  'survivor-flamethrower-back': soldier('Asker — alev silahı takılı', { stowed: 'flamethrower' }),
  walkerA: one('walkerA', 'Yürüyen — kadın'),
  walkerB: one('walkerB', 'Yürüyen — erkek'),
  spitter: one('spitter', 'Tükürgen'),
  runner: one('runner', 'Koşucu'),
  tank: one('tank', 'Tank'),
  exploder: one('exploder', 'Patlayan'),
  boss: one('boss', 'Dev'),
  pistol: gun('pistol', 'Tabanca'),
  rifle: gun('rifle', 'M4A1'),
  'rifle-drum': gun('rifleDrum', 'M4A1 — askerî tambur'),
  shotgun: gun('shotgun', 'Pompalı'),
  sniper: gun('sniper', 'Keskin nişancı tüfeği'),
  minigun: gun('minigun', 'Minigun'),
  rocket: gun('rocket', 'Roketatar'),
  flamethrower: gun('flamethrower', 'Alev silahı'),
  'flame-pack': gun('flamePack', 'Alev silahının tüpleri'),
  'rocket-shell': gun('rocketShell', 'Uçan roket'),
};
