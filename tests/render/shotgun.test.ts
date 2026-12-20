/**
 * The combat shotgun model and how the survivor holds it (beta 1.0): the
 * right hand on the grip of the stock, the butt in the right shoulder, the
 * left hand on the pump, and the muzzle where the simulation fires from.
 * The rifle with the military drum is checked here too: same hold, a drum
 * under the receiver.
 */
import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PISTOL, SHOTGUN } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import { buildM4A1 } from '../../src/render/art/models/m4a1';
import { buildShotgun, SHOTGUN_BUTT, SHOTGUN_GRAB, SHOTGUN_LENGTH, SHOTGUN_MUZZLE } from '../../src/render/art/models/shotgun';
import { GUN_MODELS, isLongGun } from '../../src/render/art/models/guns';
import {
  buildSurvivorRig,
  slungGun,
  slungMatrix,
  stowGun,
  survivorGunPoints,
  withGunInHand,
} from '../../src/render/art/models/survivor';
import { composeRig, createPose, type RigDef } from '../../src/render/rig/rig';
import { poseSurvivor, type SurvivorPoseInput } from '../../src/render/rig/poses';
import { SURVIVOR_PARTS } from '../../src/render/rig/skeletons';

function bounds(g: import('three').BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}

describe('the combat shotgun model', () => {
  for (const detail of ['game', 'hero'] as const) {
    it(`(${detail}) is about a metre long, like an 8-shot pump gun, muzzle at its front`, () => {
      const geo = buildShotgun(detail);
      const b = bounds(geo);
      // A Mossberg 590 with the 20" barrel is about 1.0 m overall.
      expect(SHOTGUN_LENGTH).toBeGreaterThan(0.95);
      expect(SHOTGUN_LENGTH).toBeLessThan(1.05);
      expect(b.max.z - b.min.z).toBeCloseTo(SHOTGUN_LENGTH, 2);
      expect(b.max.z).toBeCloseTo(SHOTGUN_MUZZLE[2], 3);
      expect(b.min.z).toBeCloseTo(SHOTGUN_BUTT[2], 2);
      expect(geo.getAttribute('color')).toBeDefined();
      expect(geo.getAttribute('glow')).toBeDefined();
      expect((geo.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
    });
  }

  it('has the pump under the barrel, in front of the receiver', () => {
    expect(SHOTGUN_GRAB[1]).toBeLessThan(SHOTGUN_MUZZLE[1]);
    expect(SHOTGUN_GRAB[2]).toBeGreaterThan(0.2);
    expect(SHOTGUN_GRAB[2]).toBeLessThan(SHOTGUN_MUZZLE[2]);
  });

  it('stays light enough for the game and richer for the card picture', () => {
    expect(triCount(buildShotgun('game'))).toBeLessThan(700);
    expect(triCount(buildShotgun('hero'))).toBeGreaterThan(triCount(buildShotgun('game')));
  });

  it('is a long gun, built from the gun table', () => {
    expect(isLongGun('shotgun')).toBe(true);
    expect(isLongGun('rifle')).toBe(true);
    expect(isLongGun('pistol')).toBe(false);
    expect(GUN_MODELS.shotgun.muzzle).toEqual(SHOTGUN_MUZZLE);
    expect(GUN_MODELS.shotgun.grab).toEqual(SHOTGUN_GRAB);
  });
});

describe('the military drum on the M4A1', () => {
  it('hangs a round drum on a short neck under the receiver: wider than the 30-round magazine, no deeper', () => {
    const plain = bounds(buildM4A1('game'));
    const drum = bounds(buildM4A1('game', { drum: true }));
    // A 12 cm drum, 7 cm thick, as in Eren's picture: its bottom is above the
    // curved magazine's tip, and it stands out on both sides of the gun.
    expect(drum.min.y).toBeGreaterThanOrEqual(plain.min.y);
    expect(drum.min.y).toBeLessThan(-0.15);
    expect(drum.max.x - drum.min.x).toBeGreaterThanOrEqual(0.07);
    expect(drum.max.x - drum.min.x).toBeGreaterThan(plain.max.x - plain.min.x + 0.015);
    // The barrel, stock and muzzle stay where they were.
    expect(drum.max.z).toBeCloseTo(plain.max.z, 3);
    expect(drum.min.z).toBeCloseTo(plain.min.z, 3);
  });

  it('stays light enough for the game and richer for the card picture', () => {
    expect(triCount(buildM4A1('game', { drum: true }))).toBeLessThan(900);
    expect(triCount(buildM4A1('hero', { drum: true }))).toBeGreaterThan(triCount(buildM4A1('game', { drum: true })));
  });
});

const HAND_R = SURVIVOR_PARTS.indexOf('handR');
const HAND_L = SURVIVOR_PARTS.indexOf('handL');
const TORSO = SURVIVOR_PARTS.indexOf('torso');

let rifleRig: RigDef | null = null;
let shotgunRig: RigDef | null = null;
/** The shotgun rig as the game builds it: the rifle rig with the shotgun in the right hand. */
function shotgunInHands(): RigDef {
  rifleRig ??= buildSurvivorRig('rifle');
  shotgunRig ??= withGunInHand(rifleRig, 'shotgun');
  return shotgunRig;
}

function posed(input: Partial<SurvivorPoseInput> = {}) {
  const rig = shotgunInHands();
  const pose = createPose(rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon: 'shotgun', ...input });
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  const g = survivorGunPoints('shotgun');
  const world = (p: readonly [number, number, number], part: number) => new Vector3(...p).applyMatrix4(mats[part]!);
  return {
    muzzle: world(g.muzzle, HAND_R),
    grabOnGun: world(g.grab!, HAND_R),
    grabInHand: world(g.supportGrip!, HAND_L),
    buttInTorso: world(g.butt!, HAND_R).applyMatrix4(mats[TORSO]!.clone().invert()),
  };
}

describe('the survivor holding the shotgun', () => {
  it('swaps only the right hand of the rifle rig: every other part is shared', () => {
    const rifle = (rifleRig ??= buildSurvivorRig('rifle'));
    const rig = shotgunInHands();
    expect(rig.parts.map((p) => p.name)).toEqual([...SURVIVOR_PARTS]);
    rig.parts.forEach((p, i) => {
      if (p.name === 'handR') expect(p.geometry).not.toBe(rifle.parts[i]!.geometry);
      else expect(p.geometry).toBe(rifle.parts[i]!.geometry);
      expect(p.pivot).toEqual(rifle.parts[i]!.pivot);
    });
  });

  it('aims the muzzle at the height and reach the simulation fires from', () => {
    const { muzzle } = posed();
    expect(Math.abs(muzzle.y - PISTOL.shotHeight)).toBeLessThan(0.03);
    expect(Math.abs(muzzle.z - SHOTGUN.muzzleForward)).toBeLessThan(0.03);
    expect(muzzle.x).toBeLessThan(0);
    expect(Math.abs(-muzzle.x - SHOTGUN.muzzleSide)).toBeLessThan(0.03);
  });

  it('puts the left hand on the pump, aimed, at the low ready and in the kick', () => {
    for (const aim of [1, 0.75, 0.5, 0.25, 0]) {
      const p = posed({ aim });
      expect(p.grabOnGun.distanceTo(p.grabInHand), `aim ${aim}`).toBeLessThan(0.012);
    }
    const r = posed({ aim: 1, recoil: 1 });
    expect(r.grabOnGun.distanceTo(r.grabInHand)).toBeLessThan(0.012);
  });

  it('keeps the left hand on the pump while running', () => {
    for (const phase of [0, 0.125, 0.25, 0.375]) {
      const p = posed({ aim: 1, moveSpeed: 5, phase });
      expect(p.grabOnGun.distanceTo(p.grabInHand), `phase ${phase}`).toBeLessThan(0.012);
    }
  });

  it('sets the butt on the front of the right chest, aimed and at the low ready', () => {
    for (const aim of [1, 0]) {
      const b = posed({ aim }).buttInTorso;
      expect(b.x, `aim ${aim}: right half`).toBeLessThan(-0.06);
      expect(b.x, `aim ${aim}: inside the shoulder`).toBeGreaterThan(-0.2);
      expect(b.y, `aim ${aim}: below the shoulder top`).toBeLessThan(0.4);
      expect(b.y, `aim ${aim}: chest height`).toBeGreaterThan(0.24);
      expect(b.z, `aim ${aim}: on the jacket, not through it`).toBeGreaterThan(0.1);
      expect(b.z, `aim ${aim}: touching it`).toBeLessThan(0.16);
    }
  });
});

describe('the shotgun put away', () => {
  it('slings it across the back like the rifle: muzzle over the left shoulder, butt at the right hip, clear of the pack', () => {
    const b = bounds(slungGun('shotgun'));
    expect(b.max.z).toBeLessThan(-0.305);
    expect(b.min.z).toBeGreaterThan(-0.42);
    const m = slungMatrix('shotgun');
    const muzzle = new Vector3(...SHOTGUN_MUZZLE).applyMatrix4(m);
    const butt = new Vector3(...SHOTGUN_BUTT).applyMatrix4(m);
    expect(muzzle.x).toBeGreaterThan(0.12);
    expect(muzzle.y).toBeGreaterThan(1.45);
    expect(butt.x).toBeLessThan(-0.12);
    expect(butt.y).toBeLessThan(1.0);
  });

  it('adds the slung shotgun to the torso only when the pistol is in the hands', () => {
    const base = buildSurvivorRig('pistol');
    const withShotgun = stowGun(base, 'pistol', 'shotgun');
    const tris = (rig: RigDef, name: string) => triCount(rig.parts.find((p) => p.name === name)!.geometry);
    for (const p of base.parts) {
      expect(tris(withShotgun, p.name) > tris(base, p.name), p.name).toBe(p.name === 'torso');
    }
  });
});
