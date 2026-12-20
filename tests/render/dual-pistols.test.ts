/**
 * The dual pistols on screen (X7): a second Glock in the left hand and a
 * second holster on the left thigh, each arm aiming its own pistol, and the
 * rig and the recoil the game view picks.
 */
import { Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { DUAL_PISTOLS, PISTOL, RUN } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import { GLOCK_MUZZLE } from '../../src/render/art/models/glock';
import { buildSurvivorRig, HOLSTER, holsteredPistol, stowGun, withDualPistols } from '../../src/render/art/models/survivor';
import { GameView, survivorLook } from '../../src/render/game-view';
import { QUALITY } from '../../src/render/quality';
import { GUN_IN_HAND, inGunHand } from '../../src/render/rig/gun-hold';
import { DUAL_ARM_IN, DUAL_ARM_OUT, poseSurvivor, type SurvivorPoseInput } from '../../src/render/rig/poses';
import { composeRig, createPose, type RigDef } from '../../src/render/rig/rig';
import { mirror, SURVIVOR_PARTS } from '../../src/render/rig/skeletons';
import { Run } from '../../src/sim/run';

const HAND_R = SURVIVOR_PARTS.indexOf('handR');
const HAND_L = SURVIVOR_PARTS.indexOf('handL');
const tris = (rig: RigDef, name: string) => triCount(rig.parts.find((p) => p.name === name)!.geometry);

// A bake takes about a second: once per file.
const pistolRig = buildSurvivorRig('pistol');
const rifleRig = buildSurvivorRig('rifle');
const dualRig = withDualPistols(pistolRig, 'pistol');

/** Muzzle of each pistol on the posed dual rig standing at the origin, facing +Z, and the wrists. */
function posed(input: Partial<SurvivorPoseInput> & { offhand: NonNullable<SurvivorPoseInput['offhand']> }) {
  const pose = createPose(dualRig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon: 'pistol', ...input });
  const mats = dualRig.parts.map(() => new Matrix4());
  composeRig(dualRig, new Matrix4(), pose, mats);
  const at = (p: readonly [number, number, number], part: number) => new Vector3(...p).applyMatrix4(mats[part]!);
  const leftMuzzle: [number, number, number] = [
    mirror(GUN_IN_HAND)[0] + GLOCK_MUZZLE[0],
    GUN_IN_HAND[1] + GLOCK_MUZZLE[1],
    GUN_IN_HAND[2] + GLOCK_MUZZLE[2],
  ];
  return {
    right: at(inGunHand(GLOCK_MUZZLE), HAND_R),
    left: at(leftMuzzle, HAND_L),
    wristR: new Vector3().setFromMatrixPosition(mats[HAND_R]!),
    wristL: new Vector3().setFromMatrixPosition(mats[HAND_L]!),
  };
}
/** Heading of a point seen from another (rad, 0 = +Z, + toward +X, the survivor's left). */
const heading = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, to.z - from.z);

describe('the survivor with the dual pistols (X7)', () => {
  it('changes only the left hand and the left thigh, keeping every pivot', () => {
    dualRig.parts.forEach((p, i) => {
      const base = pistolRig.parts[i]!;
      expect(p.pivot).toEqual(base.pivot);
      if (p.name === 'handL' || p.name === 'thighL') expect(p.geometry, p.name).not.toBe(base.geometry);
      else expect(p.geometry, p.name).toBe(base.geometry);
    });
    // The left hand holds a Glock in the same grip as the right: as many triangles.
    expect(tris(dualRig, 'handL')).toBe(tris(pistolRig, 'handR'));
    // The left thigh now carries the same holster as the right.
    expect(tris(dualRig, 'thighL')).toBe(tris(pistolRig, 'thighR'));
    expect(tris(dualRig, 'thighL')).toBeGreaterThan(tris(pistolRig, 'thighL'));
  });

  it('keeps the left hand on the handguard with the rifle out, adding only the left holster', () => {
    const rifleDual = withDualPistols(rifleRig, 'rifle');
    rifleDual.parts.forEach((p, i) => {
      if (p.name === 'thighL') expect(p.geometry).not.toBe(rifleRig.parts[i]!.geometry);
      else expect(p.geometry, p.name).toBe(rifleRig.parts[i]!.geometry);
    });
  });

  it('shades the rebuilt parts like the rest of the body: vertex colours darkened, none black', () => {
    for (const name of ['handL', 'thighL']) {
      const g = dualRig.parts.find((p) => p.name === name)!.geometry;
      const before = (name === 'handL' ? pistolRig.parts[HAND_R] : pistolRig.parts.find((p) => p.name === 'thighR'))!.geometry;
      const lum = (geo: typeof g) => {
        const c = geo.getAttribute('color').array as Float32Array;
        let sum = 0;
        for (let i = 0; i < c.length; i++) sum += c[i]!;
        return sum / c.length;
      };
      // The mirror image of a part shaded on the other side: about as dark, give or take the body's asymmetry.
      expect(Math.abs(lum(g) - lum(before)), name).toBeLessThan(0.03);
      expect(Math.min(...(g.getAttribute('color').array as Float32Array)), name).toBeGreaterThanOrEqual(0);
    }
  });

  it('holsters both pistols with the rifle out, one on each thigh, the left one mirrored in place but not in shape', () => {
    const rifleDual = stowGun(withDualPistols(rifleRig, 'rifle'), 'rifle', 'pistol', true);
    const single = stowGun(rifleRig, 'rifle', 'pistol');
    expect(tris(rifleDual, 'thighR')).toBe(tris(single, 'thighR'));
    expect(tris(rifleDual, 'thighL')).toBe(tris(single, 'thighR'));
    const r = holsteredPistol('R');
    const l = holsteredPistol('L');
    r.computeBoundingBox();
    l.computeBoundingBox();
    expect(l.boundingBox!.min.x).toBeCloseTo(-r.boundingBox!.max.x, 2);
    expect(l.boundingBox!.min.y).toBeCloseTo(r.boundingBox!.min.y, 4);
    expect(l.boundingBox!.min.x).toBeGreaterThan(-HOLSTER.centre[0] - HOLSTER.size[0]);
  });

  it('aims each pistol along its own aim, the right one to the right and the left one to the left', () => {
    for (const spread of [0, 0.3, 0.6]) {
      const p = posed({ aimAngleRel: -spread, offhand: { aimAngleRel: spread, aim: 1, recoil: 0 } });
      expect(heading(p.wristR, p.right), `right, spread ${spread}`).toBeCloseTo(-spread, 1);
      expect(heading(p.wristL, p.left), `left, spread ${spread}`).toBeCloseTo(spread, 1);
      // Level with the shot, as the simulation fires it.
      expect(Math.abs(p.right.y - PISTOL.shotHeight)).toBeLessThan(0.04);
      expect(Math.abs(p.left.y - PISTOL.shotHeight)).toBeLessThan(0.04);
    }
  });

  it('fires from where the simulation starts each pistol’s shot: ahead, one to each side', () => {
    const p = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 0 } });
    expect(Math.abs(-p.right.x - DUAL_PISTOLS.muzzleSide)).toBeLessThan(0.04);
    expect(Math.abs(p.left.x - DUAL_PISTOLS.muzzleSide)).toBeLessThan(0.04);
    expect(Math.abs(p.right.z - PISTOL.muzzleForward)).toBeLessThan(0.1);
    expect(Math.abs(p.left.z - PISTOL.muzzleForward)).toBeLessThan(0.1);
  });

  it('swings an arm out further than across the chest', () => {
    expect(DUAL_ARM_OUT).toBeGreaterThan(DUAL_ARM_IN);
    const across = posed({ aimAngleRel: 1.5, offhand: { aimAngleRel: -1.5, aim: 1, recoil: 0 } });
    // Each arm stops at DUAL_ARM_IN across the chest, relative to the chest's heading (halfway: 0).
    expect(heading(across.wristR, across.right)).toBeCloseTo(DUAL_ARM_IN, 1);
    expect(heading(across.wristL, across.left)).toBeCloseTo(-DUAL_ARM_IN, 1);
  });

  it('lowers each pistol on its own: the left at the low ready while the right aims', () => {
    const p = posed({ offhand: { aimAngleRel: 0, aim: 0, recoil: 0 } });
    expect(p.left.y).toBeLessThan(p.right.y - 0.15);
    // Pitched down: the muzzle below the wrist.
    expect(p.left.y).toBeLessThan(p.wristL.y);
  });

  it('kicks only the pistol that fired', () => {
    const still = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 0 } });
    const kicked = posed({ offhand: { aimAngleRel: 0, aim: 1, recoil: 1 } });
    expect(kicked.left.y).toBeGreaterThan(still.left.y);
    expect(kicked.left.z).toBeLessThan(still.left.z);
    // The chest rocks back with any shot, so the right pistol moves a little, far less than the left.
    expect(kicked.right.distanceTo(still.right)).toBeLessThan(kicked.left.distanceTo(still.left) / 3);
  });
});

describe('GameView with the dual pistols (X7)', () => {
  const ctx = (run: Run) =>
    ({ run, alpha: 1, dt: RUN.fixedDt, time: 0, screen: 'playing', quality: QUALITY.high }) as unknown as FrameContext;

  it('picks the rig by the gun in the hands, the gun put away, the drum and the dual pistols', () => {
    expect(survivorLook('pistol', null, false)).toBe('pistol|none|single');
    expect(survivorLook('pistol', 'rifle', false)).toBe('pistol|rifle|single');
    expect(survivorLook('rifle', 'pistol', false)).toBe('rifle|pistol|single');
    expect(survivorLook('pistol', null, true)).toBe('pistol|none|dual');
    expect(survivorLook('pistol', 'rifle', true)).toBe('pistol|rifle|dual');
    expect(survivorLook('rifle', 'pistol', true)).toBe('rifle|pistol|dual');
    expect(survivorLook('shotgun', 'pistol', false)).toBe('shotgun|pistol|single');
    expect(survivorLook('rifle', 'pistol', false, true)).toBe('rifleDrum|pistol|single');
    expect(survivorLook('pistol', 'rifle', false, true)).toBe('pistol|rifleDrum|single');
  });

  it('draws the Glock in the left hand once the attachment is taken, and kicks each hand on its own shot', () => {
    const view = new GameView(new Scene(), QUALITY.high);
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.frame(ctx(run));
    const before = view.survivor.rig.parts[HAND_L]!.geometry;
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    view.frame(ctx(run));
    const after = view.survivor.rig.parts[HAND_L]!.geometry;
    expect(after).not.toBe(before);
    expect(triCount(after)).toBe(triCount(view.survivor.rig.parts[HAND_R]!.geometry));

    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'left' }]);
    expect(view.recoilLeft).toBe(1);
    expect(view.recoil).toBe(0);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'right' }]);
    expect(view.recoil).toBe(1);
  });
});
