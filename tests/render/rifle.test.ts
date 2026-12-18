/**
 * The M4A1 Carbine model and how the survivor holds it (U3): the right hand
 * on the pistol grip, the butt in the right shoulder, the left hand on the
 * handguard, and the muzzle where the simulation fires from.
 */
import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PISTOL, RIFLE } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import { buildM4A1, M4A1_LENGTH, M4A1_MUZZLE } from '../../src/render/art/models/m4a1';
import { buildSurvivorRig, survivorGunPoints } from '../../src/render/art/models/survivor';
import { composeRig, createPose, type RigDef } from '../../src/render/rig/rig';
import { poseSurvivor, type SurvivorPoseInput } from '../../src/render/rig/poses';
import { SURVIVOR_PARTS } from '../../src/render/rig/skeletons';

describe('the M4A1 model', () => {
  for (const detail of ['game', 'hero'] as const) {
    it(`(${detail}) is as long as a real M4A1 with the stock collapsed: 756 mm`, () => {
      const geo = buildM4A1(detail);
      geo.computeBoundingBox();
      const b = geo.boundingBox as Box3;
      expect(M4A1_LENGTH).toBeCloseTo(0.756, 3);
      expect(b.max.z - b.min.z).toBeCloseTo(M4A1_LENGTH, 2);
      expect(b.max.z).toBeCloseTo(M4A1_MUZZLE[2], 3);
      expect(geo.getAttribute('color')).toBeDefined();
      expect(geo.getAttribute('glow')).toBeDefined();
      expect((geo.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
    });
  }

  it('stays light enough for the game and richer for the card picture', () => {
    expect(triCount(buildM4A1('game'))).toBeLessThan(700);
    expect(triCount(buildM4A1('hero'))).toBeGreaterThan(triCount(buildM4A1('game')));
  });
});

function totalTris(rig: RigDef): number {
  return rig.parts.reduce((n, p) => n + triCount(p.geometry), 0);
}

const HAND_R = SURVIVOR_PARTS.indexOf('handR');
const HAND_L = SURVIVOR_PARTS.indexOf('handL');
const UPPER_ARM_R = SURVIVOR_PARTS.indexOf('upperArmR');
const TORSO = SURVIVOR_PARTS.indexOf('torso');

/** World points of the gun on a posed survivor standing at the origin, facing +Z. */
const rigs = new Map<'pistol' | 'rifle', RigDef>();
function posed(weapon: 'pistol' | 'rifle', input: Partial<SurvivorPoseInput> = {}) {
  const rig = rigs.get(weapon) ?? buildSurvivorRig(weapon);
  rigs.set(weapon, rig);
  const pose = createPose(rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon, ...input });
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  const g = survivorGunPoints(weapon);
  const world = (p: readonly [number, number, number], part: number) => new Vector3(...p).applyMatrix4(mats[part]!);
  return {
    muzzle: world(g.muzzle, HAND_R),
    butt: g.butt ? world(g.butt, HAND_R) : null,
    grabOnGun: g.grab ? world(g.grab, HAND_R) : null,
    grabInHand: g.supportGrip ? world(g.supportGrip, HAND_L) : null,
    shoulderR: new Vector3().setFromMatrixPosition(mats[UPPER_ARM_R]!),
    buttInTorso: g.butt ? world(g.butt, HAND_R).applyMatrix4(mats[TORSO]!.clone().invert()) : null,
  };
}

describe('the survivor rig with each gun', () => {
  it('has the same parts with the rifle, and only the hands differ', () => {
    const pistol = buildSurvivorRig('pistol');
    const rifle = buildSurvivorRig('rifle');
    expect(rifle.parts.map((p) => p.name)).toEqual([...SURVIVOR_PARTS]);
    rifle.parts.forEach((p, i) => {
      expect(p.pivot).toEqual(pistol.parts[i]!.pivot);
      const same = p.name !== 'handR' && p.name !== 'handL';
      expect(triCount(p.geometry) === triCount(pistol.parts[i]!.geometry) || !same, p.name).toBe(true);
    });
    expect(totalTris(rifle)).toBeLessThan(4000);
  });

  it('aims the pistol muzzle at the height and reach the simulation fires from', () => {
    const { muzzle } = posed('pistol');
    expect(muzzle.y).toBeCloseTo(PISTOL.shotHeight, 1);
    expect(Math.abs(muzzle.y - PISTOL.shotHeight)).toBeLessThan(0.03);
    expect(Math.abs(muzzle.z - PISTOL.muzzleForward)).toBeLessThan(0.1);
  });

  it('aims the rifle muzzle at the same height, farther forward', () => {
    const { muzzle } = posed('rifle');
    expect(Math.abs(muzzle.y - PISTOL.shotHeight)).toBeLessThan(0.03);
    expect(Math.abs(muzzle.z - RIFLE.muzzleForward)).toBeLessThan(0.05);
    // To the right of the body's centre line (−X), as a shouldered rifle is;
    // the simulation's flash and rounds start the same distance to the right.
    expect(muzzle.x).toBeLessThan(0);
    expect(Math.abs(-muzzle.x - RIFLE.muzzleSide)).toBeLessThan(0.03);
  });

  it('puts the left hand on the handguard, aimed and at the low ready', () => {
    for (const aim of [1, 0.75, 0.5, 0.25, 0]) {
      const p = posed('rifle', { aim });
      expect(p.grabOnGun!.distanceTo(p.grabInHand!), `aim ${aim}`).toBeLessThan(0.012);
    }
    const r = posed('rifle', { aim: 1, recoil: 1 });
    expect(r.grabOnGun!.distanceTo(r.grabInHand!)).toBeLessThan(0.012);
  });

  it('keeps the left hand on the handguard while running', () => {
    for (const phase of [0, 0.125, 0.25, 0.375]) {
      const p = posed('rifle', { aim: 1, moveSpeed: 5, phase });
      expect(p.grabOnGun!.distanceTo(p.grabInHand!), `phase ${phase}`).toBeLessThan(0.012);
    }
  });

  it('sets the butt on the front of the right chest, aimed and at the low ready', () => {
    for (const aim of [1, 0]) {
      // In the torso's own frame (from its pivot): the jacket front is at z ≈ 0.115.
      const b = posed('rifle', { aim }).buttInTorso!;
      expect(b.x, `aim ${aim}: right half`).toBeLessThan(-0.06);
      expect(b.x, `aim ${aim}: inside the shoulder`).toBeGreaterThan(-0.2);
      expect(b.y, `aim ${aim}: below the shoulder top`).toBeLessThan(0.4);
      expect(b.y, `aim ${aim}: chest height`).toBeGreaterThan(0.24);
      expect(b.z, `aim ${aim}: on the jacket, not through it`).toBeGreaterThan(0.1);
      expect(b.z, `aim ${aim}: touching it`).toBeLessThan(0.16);
    }
  });
});
