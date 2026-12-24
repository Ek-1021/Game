/**
 * Keeps the survivor and the street around them visible behind the city.
 *
 * With a 58° camera, anything between the camera and the survivor hides the
 * ground behind it. For every fragment of a prop or building this patch
 * works out which ground point it hides (where the camera ray through the
 * fragment would meet the ground) and discards the fragment, with a 4×4
 * ordered dither, when that hidden point lies near the survivor:
 *
 * - tall things (walls, trees, building facades) open within `radiusTall`,
 *   so a block south of the survivor gets a see-through hole exactly where
 *   it covers the street, and stays whole everywhere else;
 * - low things (cars, benches) open only within `radiusLow`, i.e. only when
 *   they would hide the survivor themselves;
 * - nothing behind the survivor (away from the camera) and nothing below
 *   knee height is ever cut.
 *
 * On screen the hole is the projection of a ground disc around the
 * survivor, so it hugs the street instead of being an arbitrary circle.
 * Buildings also get a near cut (see OCCLUSION.near); what it opens shows the
 * rooms inside, and the cut walls in section (`indoors` in art/buildings.ts).
 *
 * The uniforms are shared objects: every patched material reads the same
 * values, updated once per frame by `updateOcclusion`. `occlusionAt` is the
 * same rule on the CPU (tests, tuning).
 *
 * Note: the world position comes from `modelMatrix`, so the patch suits
 * plain meshes (the city), not instanced ones.
 */
import { type Camera, Vector2, Vector3 } from 'three';
import { insertAfter, type ShaderPatch } from './art/shader-patch';

/** Look of the cut; tuned from in-game screenshots. */
export const OCCLUSION = {
  /** Nothing below this height is cut (kerbs, low props, wall bases stay). */
  minY: 0.6,
  /** Ground radius (m) around the survivor kept visible past low / tall occluders. */
  radiusLow: 1.6,
  radiusTall: 7,
  /** Fragment heights (m) between which the radius grows from low to tall. */
  lowHeight: 1.8,
  tallHeight: 3.2,
  /** Inner share of the radius that is fully open; the rest fades out by dither. */
  soft: 0.6,
  /** Fragments this far (m) behind the survivor, seen from the camera, are never cut… */
  behindFrom: -0.2,
  /** …and from this far in front they are cut fully (soft start between). */
  behindTo: 0.6,
  /**
   * Near cut (buildings only): on the camera side of the survivor, buildings
   * are cut down to `low` metres, fading in between `from` and `to` metres
   * in front of the survivor. Without it a block south of the survivor hides
   * the street ahead, and on a wide screen the camera (≈24 m up, ≈15 m
   * back) can sit inside a tower.
   */
  near: { from: 2, to: 5, high: 400, low: 2.2, band: 0.1 },
  /**
   * What lies wholly above `over` metres can be left out before it is drawn once all of it is
   * inside the full near cut: every pixel would be discarded, at the full price of a pixel. For that a
   * corner has to know how far its face reaches north and south (the camera always looks north):
   * the city writes that reach, up to `reach` metres, into `tint.a` (city/mesh-builder.ts; 1 = never skip).
   */
  skip: { over: 2.26, reach: 6.3 },
} as const;

export interface OcclusionUniforms {
  /** Camera position (world). */
  uOcclCam: { value: Vector3 };
  /** Survivor ground position (x, z). */
  uOcclPlayer: { value: Vector2 };
}

export function createOcclusionUniforms(): OcclusionUniforms {
  return {
    uOcclCam: { value: new Vector3(0, 100, 0) },
    uOcclPlayer: { value: new Vector2() },
  };
}

/** GLSL float literal. */
const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How much of a fragment at world position `p` is cut (0 = drawn, 1 = fully
 * open). The shader discards when this exceeds the dither threshold.
 */
export function occlusionAt(p: Vector3, u: OcclusionUniforms, opts: { near?: boolean } = {}): number {
  const O = OCCLUSION;
  const cam = u.uOcclCam.value;
  const pl = u.uOcclPlayer.value;
  if (p.y <= O.minY) return 0;
  let tx = cam.x - pl.x;
  let tz = cam.z - pl.y;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  const along = (p.x - pl.x) * tx + (p.z - pl.y) * tz;
  let cut = 0;
  if (opts.near) {
    const N = O.near;
    const cutH = N.high + (N.low - N.high) * smoothstep(N.from, N.to, along);
    cut = Math.min(1, Math.max(0, (p.y - cutH) / N.band + 0.5));
  }
  const front = smoothstep(O.behindFrom, O.behindTo, along);
  if (front <= 0 || p.y >= cam.y - 0.05) return cut;
  const t = cam.y / (cam.y - p.y);
  const gx = cam.x + (p.x - cam.x) * t - pl.x;
  const gz = cam.z + (p.z - cam.z) * t - pl.y;
  const r = O.radiusLow + (O.radiusTall - O.radiusLow) * smoothstep(O.lowHeight, O.tallHeight, p.y);
  return Math.max(cut, (1 - smoothstep(r * O.soft, r, Math.hypot(gx, gz))) * front);
}

const DITHER = /* glsl */ `
float occlDither(vec2 p) {
  const float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  ivec2 q = ivec2(mod(p, 4.0));
  return (m[q.x + q.y * 4] + 0.5) / 16.0;
}`;

/** The cut for props and buildings (see the module comment); `near` adds the building near cut. */
export function occlusionPatch(u: OcclusionUniforms, opts: { near?: boolean; skip?: boolean } = {}): ShaderPatch {
  const O = OCCLUSION;
  const N = O.near;
  const nearCode = opts.near
    ? `
  float cutH = mix(${f(N.high)}, ${f(N.low)}, smoothstep(${f(N.from)}, ${f(N.to)}, along));
  cut = clamp((vOcclWorld.y - cutH) / ${f(N.band)} + 0.5, 0.0, 1.0);`
    : '';
  // Behind the far plane, all in one point. A face with only some corners this far in is cut whole by the pixels' own rule.
  const skipCode = opts.skip
    ? `
if (tint.a < 0.99 && dot(vOcclWorld.xz - uOcclPlayer, normalize(uOcclCam.xz - uOcclPlayer + vec2(1e-5, 0.0))) > ${f(N.to)} + tint.a * ${f(O.skip.reach)}) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`
    : '';
  return {
    key: `occl${opts.near ? '-near' : ''}${opts.skip ? '-skip' : ''}`,
    apply(shader) {
      shader.uniforms.uOcclCam = u.uOcclCam;
      shader.uniforms.uOcclPlayer = u.uOcclPlayer;
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <common>', 'varying vec3 vOcclWorld;');
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <project_vertex>',
        `vOcclWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;${skipCode}`,
      );
      if (opts.skip) shader.vertexShader = insertAfter(shader.vertexShader, '#include <common>', 'uniform vec3 uOcclCam;\nuniform vec2 uOcclPlayer;');
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        `varying vec3 vOcclWorld;
uniform vec3 uOcclCam;
uniform vec2 uOcclPlayer;
${DITHER}`,
      );
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <clipping_planes_fragment>',
        `if (vOcclWorld.y > ${f(O.minY)}) {
  vec2 toCam = normalize(uOcclCam.xz - uOcclPlayer + vec2(1e-5, 0.0));
  float along = dot(vOcclWorld.xz - uOcclPlayer, toCam);
  float cut = 0.0;${nearCode}
  float front = smoothstep(${f(O.behindFrom)}, ${f(O.behindTo)}, along);
  if (front > 0.0 && vOcclWorld.y < uOcclCam.y - 0.05) {
    float t = uOcclCam.y / (uOcclCam.y - vOcclWorld.y);
    vec2 hidden = uOcclCam.xz + (vOcclWorld.xz - uOcclCam.xz) * t - uOcclPlayer;
    float r = mix(${f(O.radiusLow)}, ${f(O.radiusTall)}, smoothstep(${f(O.lowHeight)}, ${f(O.tallHeight)}, vOcclWorld.y));
    cut = max(cut, (1.0 - smoothstep(r * ${f(O.soft)}, r, length(hidden))) * front);
  }
  if (cut > occlDither(gl_FragCoord.xy)) discard;
}`,
      );
    },
  };
}

/** Copies this frame's camera and survivor position into the shared uniforms. */
export function updateOcclusion(u: OcclusionUniforms, camera: Camera, player: Vector3): void {
  u.uOcclCam.value.setFromMatrixPosition(camera.matrixWorld);
  u.uOcclPlayer.value.set(player.x, player.z);
}
