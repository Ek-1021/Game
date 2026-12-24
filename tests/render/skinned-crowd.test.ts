import { Color, Matrix4, type MeshStandardMaterial, ShaderLib, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createPose, composeRig, setPart } from '../../src/render/rig/rig';
import { WK } from '../../src/render/rig/skeletons';
import { createActor } from '../../src/render/skin/actors';
import { createRigidMaterial } from '../../src/render/skin/skin-material';
import { RIME } from '../../src/render/skin/rime';
import type { SkinnedCrowd } from '../../src/render/skin/skinned-crowd';
import { castFromDisk, posedVertices, skinModel } from './support/cast';

const cast = castFromDisk();
const crowdOf = (max: number, quality: 'high' | 'low' = 'high'): SkinnedCrowd =>
  createActor('walkerA', cast.walkerA, max, { flash: new Color(1, 1, 1), quality });

describe('SkinnedCrowd', () => {
  it('draws every body in one mesh, each with its own bones, flash, shade and heat', () => {
    const crowd = crowdOf(8);
    const rig = crowd.rig;
    const pose = createPose(rig);
    setPart(pose, WK.upperArmR, 0.5, 0.2, 0);
    const root = new Matrix4().makeRotationY(1).setPosition(-4, 0, 7);
    crowd.begin();
    crowd.add(new Matrix4().makeTranslation(3, 0, -2), pose, { flash: 0 });
    crowd.add(root, pose, { flash: 0.75, shade: -0.5, heat: 0.25, frost: 0.5 });
    crowd.end();
    expect(crowd.count).toBe(2);
    expect(crowd.mesh.visible).toBe(true);
    expect(crowd.mesh.geometry.instanceCount).toBe(2);
    const look = crowd.mesh.geometry.getAttribute('aBody');
    expect([look.getX(1), look.getY(1), look.getZ(1), look.getW(1)]).toEqual([0.75, -0.5, 0.25, 0.5]);
    // A body nothing was said about is neither hot nor frozen.
    expect([look.getZ(0), look.getW(0)]).toEqual([0, 0]);

    // The rows of the bone texture are part × bind, three texels a part.
    const parts = rig.parts.map(() => new Matrix4());
    composeRig(rig, root, pose, parts);
    const { data, width } = crowd.bones.image as unknown as { data: Float32Array; width: number };
    expect(width).toBe(rig.parts.length * 3);
    parts.forEach((p, i) => {
      const e = p.clone().multiply(crowd.model.bind[i]!).elements;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) expect(data[width * 4 + i * 12 + r * 4 + k]!).toBeCloseTo(e[r + k * 4]!, 5);
    });
  });

  it('hides itself when there is nobody to draw and leaves out bodies past its size', () => {
    const crowd = crowdOf(2);
    const pose = createPose(crowd.rig);
    crowd.begin();
    crowd.end();
    expect(crowd.mesh.visible).toBe(false);
    crowd.begin();
    expect([0, 1, 2].map(() => crowd.add(new Matrix4(), pose, { flash: 0 }))).toEqual([true, true, false]);
    crowd.end();
    expect(crowd.count).toBe(2);
  });

  it('changes its level of detail without losing its bodies, and its materials with the quality', () => {
    const crowd = crowdOf(4);
    const fine = crowd.mesh.geometry;
    crowd.begin();
    crowd.add(new Matrix4(), createPose(crowd.rig), { flash: 0 });
    crowd.end();
    crowd.setLevel(1);
    expect(crowd.mesh.geometry).not.toBe(fine);
    expect(crowd.mesh.geometry.instanceCount).toBe(1);
    expect(crowd.mesh.geometry.getIndex()!.count).toBeLessThan(fine.getIndex()!.count);
    crowd.setLevel(7);
    expect(crowd.mesh.geometry.instanceCount).toBe(1);
    expect((crowd.mesh.material as MeshStandardMaterial).isMeshStandardMaterial).toBe(true);
    expect(crowdOf(1, 'low').mesh.material.type).toBe('MeshLambertMaterial');
  });
});

describe('the model at rest', () => {
  it('stands as it was modelled when no part is turned but the arms, which hang', () => {
    const m = skinModel('walkerA');
    const verts = posedVertices(m, createPose(m.rig));
    const low = Math.min(...verts.map((v) => v.y));
    expect(Math.abs(low)).toBeLessThan(0.03);
    expect(verts.every((v) => v.distanceTo(new Vector3(0, 0.9, 0)) < 1.2)).toBe(true);
  });
});

describe('the character materials', () => {
  const compile = (m: { onBeforeCompile: (s: never, r: never) => void }, lib: { vertexShader: string; fragmentShader: string }) => {
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(shader as never, null as never);
    return shader;
  };

  it('fit three\u2019s real shaders: bones, hit flash, lifted darks and what glows', () => {
    for (const [quality, lib] of [['high', ShaderLib.physical], ['low', ShaderLib.lambert]] as const) {
      const s = compile(crowdOf(1, quality).mesh.material, lib);
      expect(s.vertexShader).toContain('transformed = ( skinned * vec4( transformed, 1.0 ) ).xyz;');
      expect(s.vertexShader).toContain('attribute vec4 aBody;');
      expect(s.fragmentShader).toContain('uFlashColor * ( vFlash * ');
      expect(s.fragmentShader).toContain('uLift');
      expect(s.fragmentShader).toContain('bodyGlow');
      // The rime of a freeze, in the same program at every quality: nothing is compiled when the cold comes.
      expect(s.fragmentShader).toContain('if ( uRimeAny > 0.0 )');
      expect(s.uniforms.uRimeAny).toBe(RIME.uRimeAny);
      expect(Object.keys(s.uniforms)).toEqual(expect.arrayContaining(['uBones', 'uFlashColor', 'uDetail', 'uGlow', 'uLift', 'uVivid']));
    }
  });

  it('cast the same posed body\u2019s shadow', () => {
    const s = compile(crowdOf(1).mesh.customDepthMaterial!, ShaderLib.depth);
    expect(s.vertexShader).toContain('bodySkin()');
  });

  it('draw a gun with the same surface but no bones', () => {
    const m = createRigidMaterial({ textures: { color: new Texture(), detail: new Texture() }, detail: 'full', lift: 4 });
    const s = compile(m, ShaderLib.physical);
    expect(s.vertexShader).not.toContain('uBones');
    expect(s.fragmentShader).toContain('diffuseColor.rgb *= 4.00');
  });
});
