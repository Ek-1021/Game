/**
 * The four guns of beta 1.2 in the picture: the sniper rifle, the minigun,
 * the rocket launcher and the flamethrower. Each model has the size of the
 * gun it is drawn from, where a figure is published; the survivor holds each
 * with both hands on it and its muzzle where the simulation fires from; the
 * flamethrower's hose runs from the pack round the hip to the wand without
 * passing through him in any pose; and each, put away, sits on his back
 * without sinking into his pack.
 */
import { Box3, type BufferGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPONS, type WeaponId } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import {
  buildFlamethrower,
  FLAMETHROWER_BUTT,
  FLAMETHROWER_GRAB,
  FLAMETHROWER_MUZZLE,
  HOSE_ROUTE,
  HOSE_SEGMENTS,
  hosePath,
  PACK_HOSE_OUTLET,
  WAND_HOSE,
  WAND_HOSE_INLET,
} from '../../src/render/art/models/flamethrower';
import { GUN_MODELS, gunPicture, isLongGun } from '../../src/render/art/models/guns';
import { buildMinigun, MINIGUN_BUTT, MINIGUN_GRAB, MINIGUN_LENGTH, MINIGUN_MUZZLE } from '../../src/render/art/models/minigun';
import { buildRocket, ROCKET_BUTT, ROCKET_GRAB, ROCKET_LENGTH, ROCKET_MUZZLE } from '../../src/render/art/models/rocket';
import { buildSniper, SNIPER_BUTT, SNIPER_GRAB, SNIPER_LENGTH, SNIPER_MUZZLE } from '../../src/render/art/models/sniper';
import {
  buildSurvivorRig,
  hoseEnds,
  slungGun,
  slungMatrix,
  stowGun,
  stowedFlamethrower,
  survivorGunPoints,
  withGunInHand,
} from '../../src/render/art/models/survivor';
import { HOSE_SAG } from '../../src/render/hose-view';
import { composeRig, createPose, type RigDef } from '../../src/render/rig/rig';
import { poseSurvivor, type SurvivorPoseInput } from '../../src/render/rig/poses';
import { SURVIVOR_PARTS } from '../../src/render/rig/skeletons';

type NewGun = 'sniper' | 'minigun' | 'rocket' | 'flamethrower';
const NEW_GUNS: readonly NewGun[] = ['sniper', 'minigun', 'rocket', 'flamethrower'];
const LONG_NEW: readonly Exclude<NewGun, 'flamethrower'>[] = ['sniper', 'minigun', 'rocket'];

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}

const MODELS = {
  sniper: { build: buildSniper, muzzle: SNIPER_MUZZLE, butt: SNIPER_BUTT, grab: SNIPER_GRAB },
  minigun: { build: buildMinigun, muzzle: MINIGUN_MUZZLE, butt: MINIGUN_BUTT, grab: MINIGUN_GRAB },
  rocket: { build: buildRocket, muzzle: ROCKET_MUZZLE, butt: ROCKET_BUTT, grab: ROCKET_GRAB },
  flamethrower: { build: buildFlamethrower, muzzle: FLAMETHROWER_MUZZLE, butt: FLAMETHROWER_BUTT, grab: FLAMETHROWER_GRAB },
} as const;

describe('the models of the guns of beta 1.2', () => {
  it('have the overall lengths of the guns they are drawn from', () => {
    // AXMC datasheet: 1250 mm with the stock out.
    expect(SNIPER_LENGTH).toBeCloseTo(1.25, 3);
    // Wikipedia, M134 infobox: 801.6 mm.
    expect(MINIGUN_LENGTH).toBeCloseTo(0.8016, 4);
    // Saab: under 1 m; Wikipedia's article: 950 mm.
    expect(ROCKET_LENGTH).toBeCloseTo(0.95, 3);
    expect(ROCKET_LENGTH).toBeLessThan(1);
  });

  for (const gun of LONG_NEW) {
    it(`(${gun}) spans its butt to its muzzle, the muzzle at the front`, () => {
      for (const detail of ['game', 'hero'] as const) {
        const geo = MODELS[gun].build(detail);
        const b = bounds(geo);
        expect(b.max.z, detail).toBeCloseTo(MODELS[gun].muzzle[2], 2);
        expect(b.min.z, detail).toBeLessThanOrEqual(MODELS[gun].butt[2] + 0.001);
        expect(geo.getAttribute('color')).toBeDefined();
        expect(geo.getAttribute('glow')).toBeDefined();
        expect((geo.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
      }
    });
  }

  it('(flamethrower) has the hose fitting behind the valve body and the nozzle at the front', () => {
    const b = bounds(buildFlamethrower('game'));
    expect(b.max.z).toBeCloseTo(FLAMETHROWER_MUZZLE[2], 2);
    expect(b.min.z).toBeCloseTo(WAND_HOSE_INLET[2], 3);
    expect(WAND_HOSE_INLET[2]).toBeLessThan(FLAMETHROWER_BUTT[2]);
    expect(WAND_HOSE[WAND_HOSE.length - 1]).toEqual(WAND_HOSE_INLET);
  });

  it('stay light enough for the game and richer for the card picture', () => {
    for (const gun of NEW_GUNS) {
      const game = triCount(MODELS[gun].build('game'));
      expect(game, gun).toBeLessThan(1000);
      expect(triCount(MODELS[gun].build('hero')), gun).toBeGreaterThan(game);
    }
  });

  it('are long guns in the gun table, with the points the hands and the simulation use', () => {
    for (const gun of NEW_GUNS) {
      expect(isLongGun(gun), gun).toBe(true);
      expect(GUN_MODELS[gun].muzzle, gun).toEqual(MODELS[gun].muzzle);
      expect(GUN_MODELS[gun].butt, gun).toEqual(MODELS[gun].butt);
      expect(GUN_MODELS[gun].grab, gun).toEqual(MODELS[gun].grab);
    }
    // The sniper's forend lies in the hand like the rifle's handguard; the
    // other three have a front grip the left hand closes round.
    expect(GUN_MODELS.sniper.support).toBe('handguard');
    for (const gun of ['minigun', 'rocket', 'flamethrower'] as const) expect(GUN_MODELS[gun].support, gun).toBe('grip');
  });

  it('show the flamethrower with its pack and hose on the cards, each other gun as it is held', () => {
    const pic = bounds(gunPicture('flamethrower'));
    const wand = bounds(buildFlamethrower('hero'));
    expect(pic.max.y - pic.min.y).toBeGreaterThan(0.45); // the tanks stand up behind the wand
    expect(triCount(gunPicture('flamethrower'))).toBeGreaterThan(triCount(buildFlamethrower('hero')));
    expect(pic.max.z - pic.min.z).toBeGreaterThanOrEqual(wand.max.z - wand.min.z - 0.001);
    for (const gun of LONG_NEW) expect(triCount(gunPicture(gun)), gun).toBe(triCount(MODELS[gun].build('hero')));
  });
});

const I = (name: string) => SURVIVOR_PARTS.indexOf(name as (typeof SURVIVOR_PARTS)[number]);
const HAND_R = I('handR');
const HAND_L = I('handL');
const TORSO = I('torso');

let rifleRig: RigDef | null = null;
const rigs = new Map<WeaponId, RigDef>();
/** The rig as the game builds it: the rifle rig with `gun` in the hands. */
function inHands(gun: WeaponId): RigDef {
  rifleRig ??= buildSurvivorRig('rifle');
  let rig = rigs.get(gun);
  if (!rig) rigs.set(gun, (rig = withGunInHand(rifleRig, gun)));
  return rig;
}

function posedMats(gun: WeaponId, input: Partial<SurvivorPoseInput> = {}): Matrix4[] {
  const rig = inHands(gun);
  const pose = createPose(rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon: gun, ...input });
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  return mats;
}

function posed(gun: WeaponId, input: Partial<SurvivorPoseInput> = {}) {
  const mats = posedMats(gun, input);
  const g = survivorGunPoints(gun);
  const world = (p: readonly [number, number, number], part: number) => new Vector3(...p).applyMatrix4(mats[part]!);
  return {
    muzzle: world(g.muzzle, HAND_R),
    grabOnGun: world(g.grab!, HAND_R),
    grabInHand: world(g.supportGrip!, HAND_L),
    buttInTorso: world(g.butt!, HAND_R).applyMatrix4(mats[TORSO]!.clone().invert()),
  };
}

/** Every pose a gun is held in: aimed to the low ready, the kick, running, running at the low ready and strafing. */
const POSES: [string, Partial<SurvivorPoseInput>][] = [
  ...[1, 0.75, 0.5, 0.25, 0].map((aim): [string, Partial<SurvivorPoseInput>] => [`aim ${aim}`, { aim }]),
  ['kick', { aim: 1, recoil: 1 }],
  ...[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((phase): [string, Partial<SurvivorPoseInput>] => [`run ${phase}`, { aim: 1, moveSpeed: 5, phase }]),
  ...[0, 0.25, 0.5, 0.75].map((phase): [string, Partial<SurvivorPoseInput>] => [`run low ${phase}`, { aim: 0, moveSpeed: 5, phase }]),
  ...[-2.5, -1.5, 1.5, 2.5].map((a): [string, Partial<SurvivorPoseInput>] => [`strafe ${a}`, { aim: 1, moveSpeed: 4, phase: 0.2, moveAngleRel: a }]),
];

describe('the survivor holding the guns of beta 1.2', () => {
  it('swaps the hands of the rifle rig and, for the flamethrower, puts the pack on the torso; every other part is shared', () => {
    const rifle = (rifleRig ??= buildSurvivorRig('rifle'));
    for (const gun of NEW_GUNS) {
      const rig = inHands(gun);
      const changed = new Set(['handR', ...(GUN_MODELS[gun].support === 'grip' ? ['handL'] : []), ...(gun === 'flamethrower' ? ['torso'] : [])]);
      expect(rig.parts.map((p) => p.name)).toEqual([...SURVIVOR_PARTS]);
      rig.parts.forEach((p, i) => {
        if (changed.has(p.name)) expect(p.geometry, `${gun} ${p.name}`).not.toBe(rifle.parts[i]!.geometry);
        else expect(p.geometry, `${gun} ${p.name}`).toBe(rifle.parts[i]!.geometry);
        expect(p.pivot).toEqual(rifle.parts[i]!.pivot);
      });
    }
  });

  it('aims each muzzle at the height its rounds fly at and where the simulation fires from', () => {
    for (const gun of NEW_GUNS) {
      const { muzzle } = posed(gun);
      const w = WEAPONS[gun];
      expect(Math.abs(muzzle.y - w.flightHeight), `${gun} height`).toBeLessThan(0.03);
      expect(Math.abs(muzzle.z - w.muzzleForward), `${gun} forward`).toBeLessThan(0.03);
      expect(muzzle.x, `${gun} right of the centre`).toBeLessThan(0);
      expect(Math.abs(-muzzle.x - w.muzzleSide), `${gun} side`).toBeLessThan(0.03);
    }
  });

  it('keeps the left hand on the forend or the front grip in every pose', () => {
    for (const gun of NEW_GUNS) {
      for (const [name, input] of POSES) {
        const p = posed(gun, input);
        expect(p.grabOnGun.distanceTo(p.grabInHand), `${gun} ${name}`).toBeLessThan(0.012);
      }
    }
  });

  it('sets the sniper\u2019s butt on the front of the right chest, aimed and at the low ready', () => {
    for (const aim of [1, 0]) {
      const b = posed('sniper', { aim }).buttInTorso;
      expect(b.x, `aim ${aim}: right half`).toBeLessThan(-0.06);
      expect(b.x, `aim ${aim}: inside the shoulder`).toBeGreaterThan(-0.2);
      expect(b.y, `aim ${aim}: chest height`).toBeGreaterThan(0.24);
      expect(b.y, `aim ${aim}: below the shoulder top`).toBeLessThan(0.4);
      expect(b.z, `aim ${aim}: on the jacket, not through it`).toBeGreaterThan(0.1);
      expect(b.z, `aim ${aim}: touching it`).toBeLessThan(0.16);
    }
  });

  it('rests the rocket launcher\u2019s shoulder pad on top of the right shoulder', () => {
    for (const aim of [1, 0]) {
      const b = posed('rocket', { aim }).buttInTorso;
      expect(b.x, `aim ${aim}: over the right shoulder`).toBeLessThan(-0.1);
      expect(b.x, `aim ${aim}`).toBeGreaterThan(-0.22);
      // The jacket's top is 0.45 above the torso's pivot, the shoulder's top about 0.47.
      expect(b.y, `aim ${aim}: above the shoulder`).toBeGreaterThan(0.47);
      expect(b.y, `aim ${aim}: resting on it`).toBeLessThan(0.55);
    }
  });

  it('holds the minigun and the flamethrower\u2019s wand in front of the right side of the chest, clear of the jacket', () => {
    for (const gun of ['minigun', 'flamethrower'] as const) {
      for (const aim of [1, 0]) {
        const b = posed(gun, { aim }).buttInTorso;
        expect(b.x, `${gun} aim ${aim}: right half`).toBeLessThan(-0.06);
        expect(b.x, `${gun} aim ${aim}`).toBeGreaterThan(-0.2);
        // The jacket's front is 0.136 in front of the torso's pivot.
        expect(b.z, `${gun} aim ${aim}: in front of the jacket`).toBeGreaterThan(0.136);
        expect(b.z, `${gun} aim ${aim}: near it`).toBeLessThan(0.25);
      }
    }
  });
});

// ── the flamethrower's hose ─────────────────────────────────────────────────

const e1 = new Vector3();
const e2 = new Vector3();
const pv = new Vector3();
const tv = new Vector3();
const qv = new Vector3();
const dir = new Vector3();
/** Whether the segment p–q passes through the triangle a, b, c. */
function crosses(p: Vector3, q: Vector3, a: Vector3, b: Vector3, c: Vector3): boolean {
  dir.subVectors(q, p);
  const len = dir.length();
  if (len < 1e-9) return false;
  dir.divideScalar(len);
  e1.subVectors(b, a);
  e2.subVectors(c, a);
  pv.crossVectors(dir, e2);
  const det = e1.dot(pv);
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det;
  tv.subVectors(p, a);
  const u = tv.dot(pv) * inv;
  if (u < 0 || u > 1) return false;
  qv.crossVectors(tv, e1);
  const v = dir.dot(qv) * inv;
  if (v < 0 || u + v > 1) return false;
  const t = e2.dot(qv) * inv;
  return t >= 0 && t <= len;
}

/** The hose as the game lays it on the survivor posed with `mats`. */
function layHose(mats: Matrix4[]): Vector3[] {
  const ends = hoseEnds(inHands('flamethrower'));
  const route = ends.route.map((p) => new Vector3(...p).applyMatrix4(mats[TORSO]!));
  const wand = ends.wand.map((p) => new Vector3(...p).applyMatrix4(mats[HAND_R]!));
  return hosePath(route, wand, HOSE_SAG, []);
}

describe('the flamethrower\u2019s hose', () => {
  it('runs from the pack\u2019s outlet, round the right hip, to the fitting at the back of the wand', () => {
    const rig = inHands('flamethrower');
    const ends = hoseEnds(rig);
    // The ends, in model space, are the outlet and the wand's points in the right hand.
    const torsoInModel = new Vector3();
    for (let k = TORSO; k >= 0; k = rig.parts[k]!.parent) torsoInModel.add(new Vector3(...rig.parts[k]!.pivot));
    expect(new Vector3(...ends.route[0]!).add(torsoInModel).distanceTo(new Vector3(...PACK_HOSE_OUTLET))).toBeLessThan(1e-9);
    expect(ends.route).toHaveLength(HOSE_ROUTE.length);
    expect(ends.wand).toHaveLength(WAND_HOSE.length);
    const mats = posedMats('flamethrower');
    const pts = layHose(mats);
    expect(pts).toHaveLength(HOSE_SEGMENTS + 1);
    expect(pts[0]!.distanceTo(new Vector3(...ends.route[0]!).applyMatrix4(mats[TORSO]!))).toBeLessThan(1e-6);
    expect(pts.at(-1)!.distanceTo(new Vector3(...ends.wand.at(-1)!).applyMatrix4(mats[HAND_R]!))).toBeLessThan(1e-6);
    // Round the right (−X) side of the body: there it is outside the jacket (x −0.2).
    const toTorso = mats[TORSO]!.clone().invert();
    expect(Math.min(...pts.map((p) => p.clone().applyMatrix4(toTorso).x))).toBeLessThan(-0.24);
  });

  it('spreads its points evenly along its length, the turn round the hip as fine as the hanging span', () => {
    const pts = layHose(posedMats('flamethrower'));
    const lengths = pts.slice(1).map((p, i) => p.distanceTo(pts[i]!));
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(2);
  });

  it('reuses the points it is given, as it is laid again every frame', () => {
    const mats = posedMats('flamethrower');
    const ends = hoseEnds(inHands('flamethrower'));
    const route = ends.route.map((p) => new Vector3(...p).applyMatrix4(mats[TORSO]!));
    const wand = ends.wand.map((p) => new Vector3(...p).applyMatrix4(mats[HAND_R]!));
    const out: Vector3[] = [];
    hosePath(route, wand, HOSE_SAG, out);
    const first = [...out];
    hosePath(route, wand, HOSE_SAG, out);
    expect(out).toHaveLength(first.length);
    out.forEach((p, i) => expect(p).toBe(first[i]));
  });

  it('passes through no part of the survivor in any pose: not the body, the legs or the arms', () => {
    // The torso is checked without the flame pack (the hose leaves the pack at
    // its outlet), the right hand with the wand but for the hose's last piece,
    // which ends at the wand's fitting.
    const plain = (rifleRig ??= buildSurvivorRig('rifle'));
    const rig = inHands('flamethrower');
    const parts = ['torso', 'pelvis', 'thighR', 'thighL', 'upperArmR', 'forearmR', 'handR', 'upperArmL', 'forearmL', 'handL'];
    const through: string[] = [];
    for (const [name, input] of POSES) {
      const mats = posedMats('flamethrower', input);
      const pts = layHose(mats);
      for (const part of parts) {
        const pos = (part === 'torso' ? plain : rig).parts[I(part)]!.geometry.getAttribute('position');
        const v = Array.from({ length: pos.count }, (_, k) => new Vector3().fromBufferAttribute(pos, k).applyMatrix4(mats[I(part)]!));
        for (let s = 0; s < pts.length - 1; s++) {
          if (part === 'handR' && s === pts.length - 2) continue;
          for (let k = 0; k < v.length; k += 3) {
            if (crosses(pts[s]!, pts[s + 1]!, v[k]!, v[k + 1]!, v[k + 2]!)) {
              through.push(`${name}: ${part} at piece ${s}`);
              break;
            }
          }
        }
      }
    }
    expect(through).toEqual([]);
  });
});

// ── put away ────────────────────────────────────────────────────────────────

describe('the guns of beta 1.2 put away', () => {
  it('sling the sniper, minigun and rocket launcher across the back like the rifle, behind the pack, however thick', () => {
    for (const gun of LONG_NEW) {
      const b = bounds(slungGun(gun));
      // The pack's front pocket is the back's farthest point at z −0.31.
      expect(b.max.z, `${gun}: behind the pack`).toBeLessThan(-0.31);
      expect(b.min.z, `${gun}: close to it`).toBeGreaterThan(-0.5);
      const m = slungMatrix(gun);
      const muzzle = new Vector3(...MODELS[gun].muzzle).applyMatrix4(m);
      const butt = new Vector3(...MODELS[gun].butt).applyMatrix4(m);
      expect(muzzle.x, `${gun}: muzzle toward the left shoulder`).toBeGreaterThan(0.12);
      expect(muzzle.y, gun).toBeGreaterThan(1.45);
      expect(butt.x, `${gun}: butt toward the right hip`).toBeLessThan(-0.12);
      expect(butt.y, gun).toBeLessThan(1.0);
    }
  });

  it('leaves the M4A1 and the shotgun slung where they were', () => {
    for (const gun of ['rifle', 'shotgun'] as const) {
      const o = new Vector3().setFromMatrixPosition(slungMatrix(gun));
      const mid = new Vector3(0, 0, (GUN_MODELS[gun].muzzle[2] + GUN_MODELS[gun].butt![2]) / 2).applyMatrix4(slungMatrix(gun));
      expect(o.z).toBeCloseTo(mid.z, 6);
      expect(mid.z).toBeCloseTo(-0.352, 6);
    }
  });

  it('puts the flamethrower on the back as a whole: the pack, the wand upright beside it and the hose between', () => {
    const b = bounds(stowedFlamethrower());
    expect(b.max.y - b.min.y).toBeGreaterThan(0.6);
    expect(b.max.z).toBeLessThan(-0.2); // behind the body
    const base = buildSurvivorRig('pistol');
    const stowed = stowGun(base, 'pistol', 'flamethrower');
    const tris = (rig: RigDef, name: string) => triCount(rig.parts.find((p) => p.name === name)!.geometry);
    for (const p of base.parts) expect(tris(stowed, p.name) > tris(base, p.name), p.name).toBe(p.name === 'torso');
  });
});
