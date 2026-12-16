import { describe, expect, it } from 'vitest';
import { BufferGeometry, Matrix4, Vector3 } from 'three';
import { chamferBox, place } from '../../src/render/art/geo';
import { composeRig, createPose, defineRig, POSE_STRIDE, setPart, type RigDef } from '../../src/render/rig/rig';
import { solveTwoBone } from '../../src/render/rig/poses';

function twoPartRig(): RigDef {
  return {
    parts: [
      { name: 'root', parent: -1, pivot: [0, 0, 0], geometry: new BufferGeometry() },
      { name: 'child', parent: 0, pivot: [1, 0, 0], geometry: new BufferGeometry() },
    ],
  };
}

function worldPos(m: Matrix4): Vector3 {
  return new Vector3().setFromMatrixPosition(m);
}

describe('composeRig', () => {
  it('a parent turned 90° about Y carries the child pivot from (1,0,0) to (0,0,-1)', () => {
    const rig = twoPartRig();
    const pose = createPose(rig);
    setPart(pose, 0, 0, Math.PI / 2, 0);
    const out = [new Matrix4(), new Matrix4()];
    composeRig(rig, new Matrix4(), pose, out);
    const p = worldPos(out[1]!);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(-1, 6);
  });

  it('root scale reaches the children', () => {
    const rig = twoPartRig();
    const out = [new Matrix4(), new Matrix4()];
    composeRig(rig, new Matrix4().makeScale(2, 2, 2), createPose(rig), out);
    expect(worldPos(out[1]!).x).toBeCloseTo(2, 6);
    expect(new Vector3().setFromMatrixScale(out[1]!).x).toBeCloseTo(2, 6);
  });

  it('root offset in the pose moves the whole body in root space', () => {
    const rig = twoPartRig();
    const pose = createPose(rig);
    pose[rig.parts.length * POSE_STRIDE + 1] = -0.5;
    const out = [new Matrix4(), new Matrix4()];
    composeRig(rig, new Matrix4().makeTranslation(3, 0, 0), pose, out);
    expect(worldPos(out[0]!).toArray()).toEqual([3, -0.5, 0]);
    expect(worldPos(out[1]!).x).toBeCloseTo(4, 6);
  });

  it('per-part scale scales that part and its children', () => {
    const rig = twoPartRig();
    const pose = createPose(rig);
    setPart(pose, 0, 0, 0, 0, 1.5);
    const out = [new Matrix4(), new Matrix4()];
    composeRig(rig, new Matrix4(), pose, out);
    expect(worldPos(out[1]!).x).toBeCloseTo(1.5, 6);
  });
});

describe('defineRig', () => {
  it('converts model-space authoring into pivot-relative parts and keeps the rest shape', () => {
    // A body at the origin and an arm hanging from a shoulder at (0.3, 1.4, 0).
    const body = place(chamferBox(0.4, 0.6, 0.3, 0, 0xffffff), { pos: [0, 1.2, 0] });
    const arm = place(chamferBox(0.1, 0.5, 0.1, 0, 0xffffff), { pos: [0.3, 1.15, 0] });
    const rig = defineRig([
      { name: 'body', parent: null, pivot: [0, 1, 0], geometry: body },
      { name: 'arm', parent: 'body', pivot: [0.3, 1.4, 0], geometry: arm },
    ]);
    expect(rig.parts[1]!.parent).toBe(0);
    const [px, py, pz] = rig.parts[1]!.pivot;
    expect(px).toBeCloseTo(0.3, 9);
    expect(py).toBeCloseTo(0.4, 9);
    expect(pz).toBeCloseTo(0, 9);
    const out = [new Matrix4(), new Matrix4()];
    composeRig(rig, new Matrix4(), createPose(rig), out);
    // the arm's lowest vertex is back at y = 0.9 in the rest pose
    const g = rig.parts[1]!.geometry.clone().applyMatrix4(out[1]!);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeCloseTo(0.9, 5);
    expect(g.boundingBox!.max.x).toBeCloseTo(0.35, 5);
  });
});

describe('solveTwoBone', () => {
  it('places the wrist on a reachable target', () => {
    const a = 0.3;
    const b = 0.27;
    const target = new Vector3(0.15, -0.1, 0.4);
    const { upper, lower } = solveTwoBone(target, a, b, new Vector3(-1, -0.5, -0.3));
    // bones hang along -Y at rest; follow the chain with the solved rotations
    const elbow = new Vector3(0, -a, 0).applyQuaternion(upper);
    const wrist = new Vector3(0, -b, 0).applyQuaternion(lower).applyQuaternion(upper).add(elbow);
    expect(wrist.distanceTo(target)).toBeLessThan(1e-4);
  });

  it('stretches straight toward a target out of reach', () => {
    const target = new Vector3(0, 0, 2);
    const { upper, lower } = solveTwoBone(target, 0.3, 0.27, new Vector3(0, -1, 0));
    const elbow = new Vector3(0, -0.3, 0).applyQuaternion(upper);
    const wrist = new Vector3(0, -0.27, 0).applyQuaternion(lower).applyQuaternion(upper).add(elbow);
    expect(wrist.clone().normalize().z).toBeCloseTo(1, 3);
    expect(wrist.length()).toBeGreaterThan(0.56);
  });
});
