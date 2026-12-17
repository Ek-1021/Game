import { Color, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { flashPatch } from '../../src/render/art/material';
import { buildWalkerRig } from '../../src/render/art/models/walker';
import { CrowdRenderer, FLASH_ATTRIBUTE } from '../../src/render/crowd';
import { BlobShadows } from '../../src/render/fx/blob-shadows';
import { composeRig, createPose } from '../../src/render/rig/rig';

const rig = buildWalkerRig();

describe('CrowdRenderer', () => {
  it('draws one instanced mesh per rig part', () => {
    const crowd = new CrowdRenderer(rig, 8, new MeshBasicMaterial());
    expect(crowd.meshes).toHaveLength(rig.parts.length);
    expect(crowd.group.children).toHaveLength(rig.parts.length);
  });

  it('places every part of an instance with composeRig and stores its flash', () => {
    const crowd = new CrowdRenderer(rig, 8, new MeshBasicMaterial());
    const pose = createPose(rig);
    pose[4 + 1] = 0.5;
    const rootA = new Matrix4().makeTranslation(3, 0, -2);
    const rootB = new Matrix4().makeRotationY(1).setPosition(-4, 0, 7);
    crowd.begin();
    crowd.add(rootA, pose, 0);
    crowd.add(rootB, pose, 0.75);
    crowd.end();

    const expected = rig.parts.map(() => new Matrix4());
    composeRig(rig, rootB, pose, expected);
    const got = new Matrix4();
    crowd.meshes.forEach((m, i) => {
      expect(m.count).toBe(2);
      m.getMatrixAt(1, got);
      got.elements.forEach((e, k) => expect(e).toBeCloseTo(expected[i]!.elements[k]!, 5));
      expect(m.geometry.getAttribute(FLASH_ATTRIBUTE).getX(1)).toBeCloseTo(0.75);
    });
  });

  it('hides the meshes when no instance is drawn and ignores instances past capacity', () => {
    const crowd = new CrowdRenderer(rig, 2, new MeshBasicMaterial());
    const pose = createPose(rig);
    crowd.begin();
    crowd.end();
    expect(crowd.meshes.every((m) => !m.visible && m.count === 0)).toBe(true);
    crowd.begin();
    const root = new Matrix4();
    expect(crowd.add(root, pose, 0)).toBe(true);
    expect(crowd.add(root, pose, 0)).toBe(true);
    expect(crowd.add(root, pose, 0)).toBe(false);
    crowd.end();
    expect(crowd.count).toBe(2);
    expect(crowd.meshes.every((m) => m.visible && m.count === 2)).toBe(true);
  });
});

describe('flashPatch', () => {
  it('reads the per-instance attribute and adds the flash colour as emissive light', () => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\nvoid main(){\n#include <color_vertex>\n}',
      fragmentShader: '#include <common>\nvoid main(){\n#include <emissivemap_fragment>\n}',
    };
    flashPatch(new Color(1, 1, 1)).apply(shader as never);
    expect(shader.vertexShader).toContain(`attribute float ${FLASH_ATTRIBUTE};`);
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance');
    expect(shader.uniforms.uFlashColor).toBeDefined();
  });
});

describe('BlobShadows', () => {
  it('lays one flat disc per caster, sized by its radius', () => {
    const blobs = new BlobShadows(4);
    blobs.begin();
    blobs.add(2, -3, 0.5);
    blobs.add(0, 0, 1.2);
    blobs.end();
    expect(blobs.mesh.count).toBe(2);
    const m = new Matrix4();
    blobs.mesh.getMatrixAt(1, m);
    const pos = new Vector3();
    const scale = new Vector3();
    m.decompose(pos, new Quaternion(), scale);
    expect(scale.x).toBeCloseTo(2.4);
    expect(scale.z).toBeCloseTo(2.4);
    blobs.mesh.getMatrixAt(0, m);
    pos.setFromMatrixPosition(m);
    expect(pos.x).toBeCloseTo(2);
    expect(pos.z).toBeCloseTo(-3);
    expect(pos.y).toBeGreaterThan(0);
    expect(pos.y).toBeLessThan(0.05);
  });

  it('fades the disc out toward its rim in the channel three.js reads for alphaMap (green)', () => {
    const blobs = new BlobShadows(1);
    const tex = (blobs.mesh.material as MeshBasicMaterial).alphaMap!;
    const { data, width, height } = tex.image as { data: Uint8Array; width: number; height: number };
    const green = (x: number, y: number) => data[(y * width + x) * 4 + 1]!;
    expect(green(width >> 1, height >> 1)).toBeGreaterThan(200);
    expect(green(0, 0)).toBe(0);
    expect(green(width - 1, height >> 1)).toBeLessThan(40);
  });
});
