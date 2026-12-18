/**
 * The M4A1 Carbine model and how the survivor holds it (U3): the right hand
 * on the pistol grip, the butt in the right shoulder, the left hand on the
 * handguard, and the muzzle where the simulation fires from.
 */
import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PISTOL, RIFLE } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import { buildM4A1, M4A1_BUTT, M4A1_LENGTH, M4A1_MUZZLE } from '../../src/render/art/models/m4a1';
import {
  buildSurvivorRig,
  HOLSTER,
  holsteredPistol,
  SLUNG_RIFLE,
  slungRifle,
  stowGun,
  survivorGunPoints,
} from '../../src/render/art/models/survivor';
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
/** The survivor rig with `weapon` in the hands, baked once per file (a bake takes about a second). */
function baked(weapon: 'pistol' | 'rifle'): RigDef {
  const rig = rigs.get(weapon) ?? buildSurvivorRig(weapon);
  rigs.set(weapon, rig);
  return rig;
}
function posed(weapon: 'pistol' | 'rifle', input: Partial<SurvivorPoseInput> = {}) {
  const rig = baked(weapon);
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

/** World corners of a geometry's bounding box. */
function bounds(g: import('three').BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}

describe('the gun that is put away (U8)', () => {
  it('holsters the pistol in the drop-leg holster: muzzle down in it, grip out of the top', () => {
    const b = bounds(holsteredPistol());
    const top = HOLSTER.centre[1] + HOLSTER.size[1] / 2;
    const bottom = HOLSTER.centre[1] - HOLSTER.size[1] / 2;
    // No deeper than the holster, and the grip stands above its mouth.
    expect(b.min.y).toBeGreaterThanOrEqual(bottom - 0.01);
    expect(b.max.y).toBeGreaterThan(top + 0.03);
    // Flat against the outside of the right thigh, as thin as the holster.
    expect(b.min.x).toBeGreaterThan(HOLSTER.centre[0] - HOLSTER.size[0]);
    expect(b.max.x).toBeLessThan(HOLSTER.centre[0] + HOLSTER.size[0]);
  });

  it('slings the rifle across the back: muzzle over the left shoulder, butt at the right hip, clear of the pack', () => {
    const g = slungRifle();
    const b = bounds(g);
    // Behind the pack's front pocket (its back face is at z = -0.31), never inside it.
    expect(b.max.z).toBeLessThan(-0.305);
    expect(b.min.z).toBeGreaterThan(-0.42);
    const muzzle = new Vector3(...M4A1_MUZZLE).applyMatrix4(SLUNG_RIFLE);
    const butt = new Vector3(...M4A1_BUTT).applyMatrix4(SLUNG_RIFLE);
    // The survivor's left is +X.
    expect(muzzle.x).toBeGreaterThan(0.12);
    expect(muzzle.y).toBeGreaterThan(1.45);
    expect(butt.x).toBeLessThan(-0.12);
    expect(butt.y).toBeLessThan(1.0);
  });

  it('adds the holstered pistol to the right thigh only, and the slung rifle to the torso only', () => {
    const plainRifle = baked('rifle');
    const rifleAndPistol = stowGun(plainRifle, 'rifle', 'pistol');
    const plainPistol = baked('pistol');
    const pistolAndRifle = stowGun(plainPistol, 'pistol', 'rifle');
    const tris = (rig: RigDef, name: string) => triCount(rig.parts.find((p) => p.name === name)!.geometry);
    for (const p of plainRifle.parts) {
      const grows = p.name === 'thighR';
      expect(tris(rifleAndPistol, p.name) > tris(plainRifle, p.name), p.name).toBe(grows);
      expect(rifleAndPistol.parts.find((q) => q.name === p.name)!.pivot).toEqual(p.pivot);
    }
    for (const p of plainPistol.parts) {
      const grows = p.name === 'torso';
      expect(tris(pistolAndRifle, p.name) > tris(plainPistol, p.name), p.name).toBe(grows);
    }
    expect(totalTris(rifleAndPistol)).toBeLessThan(4600);
    expect(totalTris(pistolAndRifle)).toBeLessThan(4600);
  });

  it('puts a gun away on a built rig without baking it again: every other part is shared', () => {
    const base = baked('rifle');
    const stowed = stowGun(base, 'rifle', 'pistol');
    stowed.parts.forEach((p, i) => {
      if (p.name === 'thighR') expect(p.geometry).not.toBe(base.parts[i]!.geometry);
      else expect(p.geometry).toBe(base.parts[i]!.geometry);
    });
    expect(triCount(stowed.parts.find((p) => p.name === 'thighR')!.geometry)).toBe(
      triCount(buildSurvivorRig('rifle', 'pistol').parts.find((p) => p.name === 'thighR')!.geometry),
    );
    expect(stowGun(base, 'rifle', null)).toBe(base);
  });

  it('never puts away the gun in the hands', () => {
    const base = baked('pistol');
    expect(stowGun(base, 'pistol', 'pistol')).toBe(base);
  });
});
