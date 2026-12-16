import { Box3, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../src/render/art/geo';
import { buildSpitterRig } from '../../src/render/art/models/spitter';
import { buildSurvivorRig } from '../../src/render/art/models/survivor';
import { buildWalkerRig } from '../../src/render/art/models/walker';
import { composeRig, createPose, type RigDef } from '../../src/render/rig/rig';
import { RigView } from '../../src/render/rig/rig-view';
import { SPITTER_PARTS, SURVIVOR_PARTS, WALKER_PARTS } from '../../src/render/rig/skeletons';

function restBounds(rig: RigDef): Box3 {
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), createPose(rig), mats);
  const box = new Box3();
  const v = new Vector3();
  rig.parts.forEach((p, i) => {
    const pos = p.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) box.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(mats[i]!));
  });
  return box;
}

function totalTris(rig: RigDef): number {
  return rig.parts.reduce((n, p) => n + triCount(p.geometry), 0);
}

function wellFormed(rig: RigDef): void {
  for (const p of rig.parts) {
    const g = p.geometry;
    expect(g.getAttribute('color'), p.name).toBeDefined();
    expect(g.getAttribute('glow'), p.name).toBeDefined();
    const pos = g.getAttribute('position').array as Float32Array;
    expect(pos.every(Number.isFinite), p.name).toBe(true);
  }
}

describe('survivor rig', () => {
  const rig = buildSurvivorRig();

  it('has the skeleton parts in order', () => {
    expect(rig.parts.map((p) => p.name)).toEqual([...SURVIVOR_PARTS]);
  });

  it('stands on the ground at about 1.8 m and faces +Z', () => {
    const b = restBounds(rig);
    expect(b.min.y).toBeGreaterThan(-0.005);
    expect(b.min.y).toBeLessThan(0.01);
    expect(b.max.y).toBeGreaterThan(1.75);
    expect(b.max.y).toBeLessThan(1.88);
    // rest pose: arms hang, the gun points forward past the toes; the pack is behind
    expect(b.max.z).toBeGreaterThan(0.2);
    expect(b.min.z).toBeLessThan(-0.28);
  });

  it('is well formed and within the hero budget', () => {
    wellFormed(rig);
    expect(totalTris(rig)).toBeLessThan(3500);
  });
});

describe('walker rig', () => {
  const rig = buildWalkerRig();

  it('has the skeleton parts in order', () => {
    expect(rig.parts.map((p) => p.name)).toEqual([...WALKER_PARTS]);
  });

  it('stands on the ground, a little shorter than the survivor', () => {
    const b = restBounds(rig);
    expect(b.min.y).toBeGreaterThan(-0.005);
    expect(b.min.y).toBeLessThan(0.01);
    expect(b.max.y).toBeGreaterThan(1.65);
    expect(b.max.y).toBeLessThan(1.8);
  });

  it('is well formed and cheap enough for a crowd of hundreds', () => {
    wellFormed(rig);
    expect(totalTris(rig)).toBeLessThan(1100);
  });

  it('has glowing eyes and nothing else glowing', () => {
    const glowing = rig.parts.filter((p) => (p.geometry.getAttribute('glow').array as Float32Array).some((g) => g > 0));
    expect(glowing.map((p) => p.name)).toEqual(['head']);
  });
});

describe('spitter rig', () => {
  const rig = buildSpitterRig();

  it('has the skeleton parts in order', () => {
    expect(rig.parts.map((p) => p.name)).toEqual([...SPITTER_PARTS]);
  });

  it('stands on the ground', () => {
    const b = restBounds(rig);
    expect(b.min.y).toBeGreaterThan(-0.005);
    expect(b.min.y).toBeLessThan(0.01);
    expect(b.max.y).toBeGreaterThan(1.7);
    expect(b.max.y).toBeLessThan(1.9);
  });

  it('is well formed and cheap enough for a crowd', () => {
    wellFormed(rig);
    expect(totalTris(rig)).toBeLessThan(1200);
  });

  it('has a glowing throat sac (the warning cue)', () => {
    const sac = rig.parts.find((p) => p.name === 'sac')!;
    const g = sac.geometry.getAttribute('glow').array as Float32Array;
    const lit = g.filter((v) => v >= 0.6).length;
    expect(lit / g.length).toBeGreaterThan(0.5);
  });
});

describe('RigView', () => {
  it('draws one mesh per part and places them with composeRig', () => {
    const rig = buildSurvivorRig();
    const view = new RigView(rig, new MeshBasicMaterial());
    expect(view.meshes).toHaveLength(rig.parts.length);
    const pose = createPose(rig);
    pose[1 * 4 + 1] = 0.7; // twist the torso
    view.apply(pose);
    const expected = rig.parts.map(() => new Matrix4());
    composeRig(rig, new Matrix4(), pose, expected);
    view.meshes.forEach((m, i) => {
      expect(m.matrixAutoUpdate).toBe(false);
      m.matrix.elements.forEach((e, k) => expect(e).toBeCloseTo(expected[i]!.elements[k]!, 6));
    });
  });
});
