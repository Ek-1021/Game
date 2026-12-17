import { Color, PerspectiveCamera, ShaderLib, UniformsUtils, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import {
  CAP,
  capPatch,
  capPlanePoint,
  createOcclusionUniforms,
  OCCLUSION,
  occlusionAt,
  occlusionPatch,
  updateOcclusion,
} from '../../src/render/occlusion';

function shaderOf(lib: 'standard' | 'lambert'): WebGLProgramParametersWithUniforms {
  const src = ShaderLib[lib];
  return {
    uniforms: UniformsUtils.clone(src.uniforms),
    vertexShader: src.vertexShader,
    fragmentShader: src.fragmentShader,
  } as unknown as WebGLProgramParametersWithUniforms;
}

const PITCH = (58 * Math.PI) / 180;
const DIST = 28.6;

/** The play camera as CameraRig frames it on a 16:9 screen, following a survivor at (px, pz). */
function playCamera(px = 0, pz = 0): PerspectiveCamera {
  const cam = new PerspectiveCamera(40, 16 / 9, 7, 130);
  cam.position.set(px, 0.9 + DIST * Math.sin(PITCH), pz + DIST * Math.cos(PITCH));
  cam.lookAt(px, 0.9, pz);
  cam.updateMatrixWorld();
  return cam;
}

function setup(px = 0, pz = 0) {
  const u = createOcclusionUniforms();
  const cam = playCamera(px, pz);
  updateOcclusion(u, cam, new Vector3(px, 0, pz));
  const cut = (x: number, y: number, z: number) => occlusionAt(new Vector3(x, y, z), u);
  const cutNear = (x: number, y: number, z: number) => occlusionAt(new Vector3(x, y, z), u, { near: true });
  return { u, cam, cut, cutNear };
}

describe('occlusionPatch', () => {
  it('cuts with a dithered discard in both material kinds and shares one set of uniforms', () => {
    const u = createOcclusionUniforms();
    for (const lib of ['standard', 'lambert'] as const) {
      const shader = shaderOf(lib);
      const patch = occlusionPatch(u);
      patch.apply(shader);
      expect(patch.key).toBe('occl');
      expect(shader.vertexShader).toContain('vOcclWorld');
      expect(shader.fragmentShader).toContain('discard');
      expect(shader.fragmentShader).toContain('gl_FragCoord');
      expect(shader.uniforms.uOcclCam).toBe(u.uOcclCam);
      expect(shader.uniforms.uOcclPlayer).toBe(u.uOcclPlayer);
    }
  });

  it('adds the near cut for buildings under its own cache key', () => {
    const u = createOcclusionUniforms();
    const plain = occlusionPatch(u);
    const near = occlusionPatch(u, { near: true });
    expect(near.key).not.toBe(plain.key);
    const a = shaderOf('standard');
    const b = shaderOf('standard');
    plain.apply(a);
    near.apply(b);
    expect(a.fragmentShader).not.toContain(String(OCCLUSION.near.low));
    expect(b.fragmentShader).toContain(String(OCCLUSION.near.low));
  });

  it('paints back faces as one flat, unshadowed section cap so a cut building reads as a solid block', () => {
    const shader = shaderOf('standard');
    const color = new Color(0.1, 0.2, 0.3);
    const line = new Color(0.2, 0.3, 0.4);
    const u = createOcclusionUniforms();
    const p = capPatch(u, color, line);
    p.apply(shader);
    expect(p.key).toBe('cap');
    // The hatch is laid out on the cut plane seen through the camera (capPlanePoint).
    expect(shader.uniforms.uCapCam).toBe(u.uOcclCam);
    expect(shader.fragmentShader).toContain(String(CAP.planeY));
    expect(shader.vertexShader).toContain('vCapWorld');
    // The cap (base colour with a diagonal section hatch) replaces the lit result: the cut-away
    // upper floors are still in the shadow map and must not darken it.
    expect(shader.fragmentShader).toMatch(/if \(!gl_FrontFacing\) \{[^}]*outgoingLight = mix\(uCapColor, uCapLine, [^}]*\}\s*#include <opaque_fragment>/);
    expect((shader.uniforms.uCapColor as { value: Color }).value).toBe(color);
    expect((shader.uniforms.uCapLine as { value: Color }).value).toBe(line);
  });
});

describe('capPlanePoint (where the cap hatch is drawn)', () => {
  it('projects a back face along the view ray onto the cut plane, so walls at any depth share one flat hatch', () => {
    const cam = new Vector3(3, 25, 15);
    const onRay = (t: number) => cam.clone().lerp(new Vector3(1, 0.5, 2), t);
    const a = capPlanePoint(onRay(0.9), cam);
    const b = capPlanePoint(onRay(0.97), cam);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
    // A point on the plane maps to itself.
    const p = new Vector3(-4, CAP.planeY, 7);
    const q = capPlanePoint(p, cam);
    expect(q.x).toBeCloseTo(-4, 6);
    expect(q.y).toBeCloseTo(7, 6);
  });
});

describe('updateOcclusion', () => {
  it('tracks the camera and the survivor', () => {
    const { u, cam } = setup(5, -7);
    expect(u.uOcclCam.value.distanceTo(cam.position)).toBeLessThan(1e-9);
    expect(u.uOcclPlayer.value.x).toBe(5);
    expect(u.uOcclPlayer.value.y).toBe(-7);
  });
});

describe('occlusionAt (the cut rule the shader applies)', () => {
  it('opens a tall building between the camera and the survivor where it hides the street', () => {
    const { cut } = setup();
    // South facade of a 5-storey block 6 m south of the survivor, straight in front:
    // at 10 m it hides the survivor's own spot, at 8 m the street just south of it.
    expect(cut(0, 10, 6)).toBe(1);
    expect(cut(0, 8, 7)).toBe(1);
    // Its roof edge hides ground ~10 m north of the survivor: kept (it is drawn above the hole).
    expect(cut(0, 16, 6)).toBe(0);
    // The same building far off to the side hides ground well away from the survivor: kept.
    expect(cut(16, 16, 6)).toBe(0);
  });

  it('keeps low props unless they hide the survivor itself', () => {
    const { cut } = setup();
    // Car roof (1.4 m) three metres south: hides ground ~1 m behind it, not the survivor.
    expect(cut(0, 1.4, 3.5)).toBe(0);
    // A car roof right in front of the survivor's feet is opened.
    expect(cut(0, 1.4, 1.2)).toBe(1);
    // Nothing below knee height is cut.
    expect(cut(0, OCCLUSION.minY - 0.1, 0.5)).toBe(0);
  });

  it('never cuts what is behind the survivor or above the camera', () => {
    const { cut } = setup();
    // Facade of a building north of the survivor (behind it on screen).
    expect(cut(0, 6, -6)).toBe(0);
    expect(cut(0, 4, -3)).toBe(0);
    expect(cut(0, 2, -2)).toBe(0);
    // Top of a tall tower north of the survivor: no ground behind it near the survivor.
    expect(cut(2, 30, -8)).toBe(0);
  });

  it('fades out at the rim instead of ending in a hard edge', () => {
    const { cut } = setup();
    const r = OCCLUSION.radiusTall;
    // A tall fragment whose hidden ground point sits right at the rim of the cut.
    let partial = 0;
    for (let x = 0; x < r * 2; x += 0.05) {
      const c = cut(x, 12, 6);
      if (c > 0.05 && c < 0.95) partial++;
    }
    expect(partial).toBeGreaterThan(3);
  });

  it('with the near cut, lowers buildings on the camera side of the survivor to one storey', () => {
    const { cut, cutNear } = setup();
    // Upper floors of a block 8 m south of the survivor: only partly opened by the hole rule…
    expect(cut(0, 6, 8)).toBeLessThan(1);
    // …but fully removed by the near cut, along the whole street.
    expect(cutNear(0, 6, 8)).toBe(1);
    expect(cutNear(-15, 12, 9)).toBe(1);
    expect(cutNear(15, 20, 12)).toBe(1);
    // The ground floor stays (here one far enough south that the hole rule leaves it alone too).
    expect(cutNear(0, OCCLUSION.near.low - OCCLUSION.near.band, 10)).toBe(0);
    // Buildings beside or behind the survivor keep their height.
    expect(cutNear(10, 15, 0)).toBe(0);
    expect(cutNear(0, 15, -8)).toBe(0);
  });
});
