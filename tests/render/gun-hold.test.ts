/**
 * How the soldier holds every gun: the right hand on its grip, the left on
 * the handguard, the pump or the front grip in every pose, the butt against
 * him, the muzzle where the simulation fires from; a pistol in each hand with
 * the dual pistols; and the flamethrower's hose from the pack round the hip
 * to the wand, through no part of him.
 */
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DUAL_PISTOLS, PISTOL, WEAPONS, type WeaponId } from '../../src/config/balance';
import { hoseEnds } from '../../src/render/art/models/carry';
import { GUN_MODELS, isLongGun } from '../../src/render/art/models/guns';
import { HOSE_ROUTE, HOSE_SEGMENTS, hosePath, PACK_HOSE_OUTLET, WAND_HOSE, WAND_HOSE_INLET } from '../../src/render/art/models/hose';
import { HOSE_SAG } from '../../src/render/hose-view';
import { modelPivot } from '../../src/render/rig/gait';
import { FRONT_GRIP_IN_HAND, inGunHand, LEFT_GRIP_TURN, supportGripInHand } from '../../src/render/rig/gun-hold';
import { DUAL_ARM_IN, DUAL_ARM_OUT, poseSurvivor, type SurvivorPoseInput } from '../../src/render/rig/poses';
import { composeRig, createPose, type Pose } from '../../src/render/rig/rig';
import { SV } from '../../src/render/rig/skeletons';
import { ownerParts, posedVertices, skinModel } from './support/cast';
import { Quaternion } from 'three';

const soldier = skinModel('soldier');
const rig = soldier.rig;
const LONG = (Object.keys(WEAPONS) as WeaponId[]).filter(isLongGun);

function poseOf(gun: WeaponId, input: Partial<SurvivorPoseInput> = {}): Pose {
  const pose = createPose(rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon: gun, ...input });
  return pose;
}
function matsOf(pose: Pose): Matrix4[] {
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  return mats;
}
type P3 = readonly [number, number, number];
const world = (mats: Matrix4[], part: number, p: P3) => new Vector3(...p).applyMatrix4(mats[part]!);

/** Every pose a gun is held in: aimed to the low ready, the kick, running, running at the low ready and strafing. */
const POSES: [string, Partial<SurvivorPoseInput>][] = [
  ...[1, 0.75, 0.5, 0.25, 0].map((aim): [string, Partial<SurvivorPoseInput>] => [`aim ${aim}`, { aim }]),
  ['kick', { aim: 1, recoil: 1 }],
  ...[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((phase): [string, Partial<SurvivorPoseInput>] => [`run ${phase}`, { moveSpeed: 5, phase }]),
  ...[0, 0.25, 0.5, 0.75].map((phase): [string, Partial<SurvivorPoseInput>] => [`run low ${phase}`, { aim: 0, moveSpeed: 5, phase }]),
  ...[-2.5, -1.5, 1.5, 2.5].map((a): [string, Partial<SurvivorPoseInput>] => [`strafe ${a}`, { moveSpeed: 4, phase: 0.2, moveAngleRel: a }]),
];

describe('the soldier with a gun in his hands', () => {
  it('aims each muzzle at the height its rounds fly at and where the simulation fires from', () => {
    for (const gun of Object.keys(WEAPONS) as WeaponId[]) {
      const muzzle = world(matsOf(poseOf(gun)), SV.handR, inGunHand(GUN_MODELS[gun].muzzle));
      const w = WEAPONS[gun];
      expect(Math.abs(muzzle.y - ('flightHeight' in w ? w.flightHeight : PISTOL.shotHeight)), `${gun} height ${muzzle.y}`).toBeLessThan(0.04);
      expect(Math.abs(muzzle.z - w.muzzleForward), `${gun} forward ${muzzle.z}`).toBeLessThan(isLongGun(gun) ? 0.06 : 0.1);
      expect(Math.abs(-muzzle.x - ('muzzleSide' in w ? (w.muzzleSide as number) : 0)), `${gun} side ${-muzzle.x}`).toBeLessThan(0.05);
    }
  });

  it('keeps the left hand on the handguard, the pump or the front grip in every pose', () => {
    for (const gun of LONG) {
      for (const [name, input] of POSES) {
        const mats = matsOf(poseOf(gun, input));
        const onGun = world(mats, SV.handR, inGunHand(GUN_MODELS[gun].grab!));
        // A front grip is held by a hand turned to close round it.
        const inHand = new Vector3(...supportGripInHand(gun)!);
        if (GUN_MODELS[gun].support === 'grip') inHand.applyQuaternion(new Quaternion(...LEFT_GRIP_TURN).invert());
        expect(onGun.distanceTo(inHand.applyMatrix4(mats[SV.handL]!)), `${gun} ${name}`).toBeLessThan(0.015);
      }
    }
  });

  it('braces a long gun\u2019s butt against his right side, in the shoulder or just in front of it', () => {
    const own = ownerParts(soldier);
    for (const gun of LONG) {
      for (const aim of [1, 0]) {
        const pose = poseOf(gun, { aim });
        const butt = world(matsOf(pose), SV.handR, inGunHand(GUN_MODELS[gun].butt!));
        let near = Infinity;
        posedVertices(soldier, pose).forEach((v, i) => {
          if (own[i] === SV.torso || own[i] === SV.upperArmR) near = Math.min(near, v.distanceTo(butt));
        });
        expect(near, `${gun} aim ${aim}`).toBeLessThan(gun === 'minigun' || gun === 'flamethrower' ? 0.2 : 0.09);
        expect(butt.x, `${gun} aim ${aim}: his right`).toBeLessThan(-0.03);
      }
    }
  });
});

describe('the dual pistols', () => {
  /** Each pistol's muzzle, and the wrists: the left hand is turned round its grip as in SoldierView. */
  function posed(input: Partial<SurvivorPoseInput> & { offhand: NonNullable<SurvivorPoseInput['offhand']> }) {
    const mats = matsOf(poseOf('pistol', input));
    const m = GUN_MODELS.pistol.muzzle;
    const left = new Vector3(FRONT_GRIP_IN_HAND[0] + m[0], FRONT_GRIP_IN_HAND[1] + m[1], FRONT_GRIP_IN_HAND[2] + m[2]);
    left.applyQuaternion(new Quaternion(...LEFT_GRIP_TURN).invert());
    return {
      right: world(mats, SV.handR, inGunHand(m)),
      left: left.applyMatrix4(mats[SV.handL]!),
      wristR: new Vector3().setFromMatrixPosition(mats[SV.handR]!),
      wristL: new Vector3().setFromMatrixPosition(mats[SV.handL]!),
    };
  }
  /** Heading from the wrist to the muzzle, less the pistol's offset to the inside of the hand. */
  const heading = (wrist: Vector3, muzzle: Vector3, side: 1 | -1) => {
    const m = GUN_MODELS.pistol.muzzle;
    return Math.atan2(muzzle.x - wrist.x, muzzle.z - wrist.z) - side * Math.atan2(inGunHand(m)[0], inGunHand(m)[2]);
  };

  it('aim each along its own aim, level with the shot', () => {
    for (const spread of [0, 0.3, 0.6]) {
      const p = posed({ aimAngleRel: -spread, offhand: { aimAngleRel: spread, aim: 1, recoil: 0 } });
      expect(heading(p.wristR, p.right, 1), `right, spread ${spread}`).toBeCloseTo(-spread, 1);
      expect(heading(p.wristL, p.left, -1), `left, spread ${spread}`).toBeCloseTo(spread, 1);
      expect(Math.abs(p.right.y - PISTOL.shotHeight)).toBeLessThan(0.05);
      expect(Math.abs(p.left.y - PISTOL.shotHeight)).toBeLessThan(0.05);
    }
  });

  it('fire from where the simulation starts each shot: ahead, one to each side', () => {
    const p = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 0 } });
    expect(Math.abs(-p.right.x - DUAL_PISTOLS.muzzleSide)).toBeLessThan(0.05);
    expect(Math.abs(p.left.x - DUAL_PISTOLS.muzzleSide)).toBeLessThan(0.05);
    expect(Math.abs(p.right.z - PISTOL.muzzleForward)).toBeLessThan(0.1);
    expect(Math.abs(p.left.z - PISTOL.muzzleForward)).toBeLessThan(0.1);
  });

  it('swing an arm out further than across the chest', () => {
    expect(DUAL_ARM_OUT).toBeGreaterThan(DUAL_ARM_IN);
    const across = posed({ aimAngleRel: 1.5, offhand: { aimAngleRel: -1.5, aim: 1, recoil: 0 } });
    expect(heading(across.wristR, across.right, 1)).toBeCloseTo(DUAL_ARM_IN, 1);
    expect(heading(across.wristL, across.left, -1)).toBeCloseTo(-DUAL_ARM_IN, 1);
  });

  it('are lowered each on its own, and only the one that fired kicks', () => {
    const low = posed({ offhand: { aimAngleRel: 0, aim: 0, recoil: 0 } });
    expect(low.left.y).toBeLessThan(low.right.y - 0.15);
    const still = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 0 } });
    const kicked = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 1 } });
    expect(kicked.left.y).toBeGreaterThan(still.left.y);
    // The chest rocks back with any shot, so the right pistol moves a little, far less than the left.
    expect(kicked.right.distanceTo(still.right)).toBeLessThan(kicked.left.distanceTo(still.left) / 3);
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

/** The hose as the game lays it on the soldier posed with `mats`. */
function layHose(mats: Matrix4[], out: Vector3[] = []): Vector3[] {
  const ends = hoseEnds(rig, true);
  const route = ends.route.map((p) => world(mats, SV.torso, p));
  const wand = ends.wand.map((p) => world(mats, SV.handR, p));
  return hosePath(route, wand, HOSE_SAG, out);
}

describe('the flamethrower\u2019s hose', () => {
  it('runs from the pack\u2019s outlet, round the right hip, to the fitting at the back of the wand', () => {
    const ends = hoseEnds(rig, true);
    const torso = new Vector3(...modelPivot(rig, 'torso'));
    expect(new Vector3(...ends.route[0]!).add(torso).distanceTo(new Vector3(...PACK_HOSE_OUTLET))).toBeLessThan(1e-9);
    expect(ends.route).toHaveLength(HOSE_ROUTE.length);
    expect(WAND_HOSE.at(-1)).toEqual(WAND_HOSE_INLET);
    const mats = matsOf(poseOf('flamethrower'));
    const pts = layHose(mats);
    expect(pts).toHaveLength(HOSE_SEGMENTS + 1);
    expect(pts[0]!.distanceTo(world(mats, SV.torso, ends.route[0]!))).toBeLessThan(1e-6);
    expect(pts.at(-1)!.distanceTo(world(mats, SV.handR, ends.wand.at(-1)!))).toBeLessThan(1e-6);
  });

  it('spreads its points evenly along its length and reuses the points it is given', () => {
    const mats = matsOf(poseOf('flamethrower'));
    const out: Vector3[] = [];
    const pts = layHose(mats, out);
    const lengths = pts.slice(1).map((p, i) => p.distanceTo(pts[i]!));
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(2);
    const first = [...out];
    layHose(mats, out);
    out.forEach((p, i) => expect(p).toBe(first[i]));
  });

  it('passes through no part of him in any pose: not the body, the legs or the arms', () => {
    const own = ownerParts(soldier);
    const index = soldier.levels[1]!.getIndex()!.array;
    const through: string[] = [];
    for (const [name, input] of POSES) {
      const pose = poseOf('flamethrower', input);
      const pts = layHose(matsOf(pose));
      const v = posedVertices(soldier, pose);
      for (let k = 0; k < index.length; k += 3) {
        const [a, b, c] = [index[k]!, index[k + 1]!, index[k + 2]!];
        const part = own[a]!;
        // The hose leaves the pack at its outlet and ends at the wand in the right hand.
        for (let s = 1; s < pts.length - 1 - (part === SV.handR ? 1 : 0); s++) {
          if (crosses(pts[s]!, pts[s + 1]!, v[a]!, v[b]!, v[c]!)) through.push(`${name}: ${rig.parts[part]!.name} at piece ${s}`);
        }
      }
    }
    expect([...new Set(through)]).toEqual([]);
  });
});
