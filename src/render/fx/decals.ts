/**
 * What fights leave on the ground: zombie blood where they fell, glowing acid
 * where spit landed, soot, a cracked street. `max` flat sheets in one
 * InstancedMesh; a stain holds for its life, fades over its last `fade`
 * seconds and frees its slot. When all are taken the oldest makes room.
 *
 * Their pictures share one page (`splats.webp`, painted by
 * scripts/models/splat_texture.py). Which of them a stain shows and how far it
 * has faded are per instance, patched into the stock material. The page comes
 * with the character files, before play starts (`equip`); until then nothing
 * shows.
 */
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  type Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { Rng } from '../../core/rng';
import { groundHeightAt } from '../art/ground';
import { radialTexture } from './shared';
import { withVision } from '../art/vision';
import { withDayGlow } from './day-glow';

export type DecalBlending = 'normal' | 'additive';

/** The painted ones: `soot` is where something burnt, `blast` what an explosion throws outward, `crack` a Tank's fists. */
export type SplatLook = 'blood' | 'acid' | 'soot' | 'blast' | 'crack';
/** What a set shows if `add` does not say; `ring` is no picture but a thin ring round a faint disc (where a Tank's fists will land). */
export type DecalShape = SplatLook | 'ring';

/** Where each look's pictures lie on the page: x, y and size, in shares of it. */
export const SPLAT_PLACES: Readonly<Record<SplatLook, readonly (readonly [number, number, number])[]>> = {
  blood: [[0, 0, 0.25], [0.25, 0, 0.25], [0.5, 0, 0.25], [0.75, 0, 0.25]],
  acid: [[0, 0.25, 0.25], [0.25, 0.25, 0.25]],
  soot: [[0.5, 0.25, 0.25], [0.75, 0.25, 0.25]],
  blast: [[0, 0.5, 0.5]],
  crack: [[0.5, 0.5, 0.5]],
};

/** Name of the per-instance alpha attribute. */
export const DECAL_ALPHA = 'decalAlpha';
/** Name of the per-instance place on the page. */
export const DECAL_PLACE = 'decalPlace';
/** Linear light of what is wet or freshly broken in a stain. */
const SHINE = 0.16;
/** Above the street and its painted marks, below anything standing on it. */
const LIFT = 0.012;
/** Seconds a fresh stain takes to spread to full size. */
const SPREAD = 0.18;

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _y = new Vector3(0, 1, 0);
const _c = new Color();

/** Pushes one upward-facing triangle; its corners go round from +x to +z. */
function upTri(pos: number[], ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void {
  pos.push(ax, 0, az, cx, 0, cz, bx, 0, bz);
}

function flatGeometry(pos: number[], uv: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * A thin ring at radius ~0.5 around a faint disc, lying in XZ. Additive sets
 * read alpha from a radial mask through the UVs, so the ring's UVs sit at
 * the mask's centre (full strength) and the disc's part way out (~a quarter).
 */
function ringGeometry(): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const n = 40;
  const inner = 0.455;
  const discUv = [0.5 + 0.414, 0.5];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const [c0, s0, c1, s1] = [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)];
    // the ring: two triangles between the inner and outer circle
    upTri(pos, c0 * inner, s0 * inner, c0 * 0.5, s0 * 0.5, c1 * 0.5, s1 * 0.5);
    upTri(pos, c0 * inner, s0 * inner, c1 * 0.5, s1 * 0.5, c1 * inner, s1 * inner);
    for (let k = 0; k < 6; k++) uv.push(0.5, 0.5);
    // the faint disc inside it
    upTri(pos, 0, 0, c0 * inner, s0 * inner, c1 * inner, s1 * inner);
    for (let k = 0; k < 3; k++) uv.push(discUv[0]!, discUv[1]!);
  }
  return flatGeometry(pos, uv);
}

/** One square metre of ground, facing up, for a picture. */
function sheetGeometry(): BufferGeometry {
  const pos: number[] = [];
  upTri(pos, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5);
  upTri(pos, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5);
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i]! + 0.5, pos[i + 2]! + 0.5);
  return flatGeometry(pos, uv);
}

/** Adds `decalAlpha` to a stock material's shaders and, for the painted ones, their picture. */
function patchAlpha(shader: WebGLProgramParametersWithUniforms, picture?: { value: Texture | null }): void {
  let [vertex, fragment] = [`attribute float ${DECAL_ALPHA};\nvarying float vDecalAlpha;`, 'varying float vDecalAlpha;'];
  let [corner, colour] = [`vDecalAlpha = ${DECAL_ALPHA};`, 'diffuseColor.a *= vDecalAlpha;'];
  if (picture) {
    shader.uniforms['uSplats'] = picture;
    vertex += `\nattribute vec3 ${DECAL_PLACE};\nvarying vec2 vSplat;`;
    corner += `\nvSplat = ${DECAL_PLACE}.xy + uv * ${DECAL_PLACE}.z;`;
    fragment += '\nvarying vec2 vSplat;\nuniform sampler2D uSplats;';
    colour += [
      '\nvec4 splat = texture2D( uSplats, vSplat );',
      'diffuseColor.rgb = diffuseColor.rgb * min( splat.r * 2.0, 1.0 ) + max( splat.r * 2.0 - 1.0, 0.0 ) * SPLAT_SHINE;',
      'diffuseColor.a *= splat.a;',
    ].join('\n');
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${vertex}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${corner}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${fragment}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${colour}`);
}

export class Decals {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial | MeshBasicMaterial>;
  private readonly alpha: InstancedBufferAttribute;
  private readonly place: InstancedBufferAttribute;
  private readonly picture = { value: null as Texture | null };
  /** x, z, y, size, rotation, age, life, fade per slot */
  private readonly prm: Float32Array;
  private readonly col: Float32Array;
  /** x, y and size of its picture on the page, per slot */
  private readonly pic: Float32Array;
  private readonly live: Uint8Array;
  private next = 0;

  constructor(
    readonly max: number,
    blending: DecalBlending,
    private readonly rng: Rng = new Rng(0xdeca1),
    private readonly shape: DecalShape = 'blood',
  ) {
    this.prm = new Float32Array(max * 8);
    this.col = new Float32Array(max * 3);
    this.pic = new Float32Array(max * 3);
    this.live = new Uint8Array(max);
    const painted = shape !== 'ring';
    const geo = painted ? sheetGeometry() : ringGeometry();
    this.alpha = new InstancedBufferAttribute(new Float32Array(max), 1);
    this.alpha.setUsage(DynamicDrawUsage);
    geo.setAttribute(DECAL_ALPHA, this.alpha);
    this.place = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.place.setUsage(DynamicDrawUsage);
    if (painted) geo.setAttribute(DECAL_PLACE, this.place);
    const common = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const mat =
      blending === 'additive'
        ? new MeshBasicMaterial({ ...common, ...(painted ? {} : { alphaMap: radialTexture(1.2) }), fog: false, toneMapped: false })
        : new MeshLambertMaterial({ ...common });
    mat.defines = { ...mat.defines, ...(painted ? { SPLAT_SHINE: SHINE.toFixed(2) } : {}) };
    mat.onBeforeCompile = (shader) => patchAlpha(shader, painted ? this.picture : undefined);
    mat.customProgramCacheKey = () => (painted ? 'decal-splat' : 'decal-alpha');
    // Blood and scorch are lit like the ground, so the night's dark covers them; a glow shines through it.
    if (blending === 'additive') withDayGlow(mat as MeshBasicMaterial);
    else withVision(mat);
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    this.mesh.name = `decals:${blending}:${shape}`;
  }

  /** Gives it the page of pictures. */
  equip(page: Texture): void {
    this.picture.value = page;
  }

  /**
   * Lays a stain of diameter `size` at (x, z) that lasts `life` s, fading over
   * its last `fade` s. Returns its slot, for remove().
   */
  add(x: number, z: number, size: number, color: number, life: number, fade: number, look: DecalShape = this.shape): number {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const p = i * 8;
    this.prm[p] = x;
    this.prm[p + 1] = z;
    this.prm[p + 2] = groundHeightAt(x, z) + LIFT;
    this.prm[p + 3] = size * this.rng.range(0.85, 1.15);
    this.prm[p + 4] = this.rng.next() * Math.PI * 2;
    this.prm[p + 5] = 0;
    this.prm[p + 6] = life;
    this.prm[p + 7] = Math.max(1e-3, Math.min(fade, life));
    _c.setHex(color);
    this.col.set([_c.r, _c.g, _c.b], i * 3);
    if (look !== 'ring') {
      const places = SPLAT_PLACES[look];
      this.pic.set(places[Math.floor(this.rng.next() * places.length)]!, i * 3);
    }
    this.live[i] = 1;
    return i;
  }

  /** Takes a stain away at once (e.g. a warning whose cause is gone). */
  remove(slot: number): void {
    if (slot >= 0 && slot < this.max) this.live[slot] = 0;
  }

  update(dt: number): void {
    let n = 0;
    // Oldest first, so newer stains draw over older ones.
    for (let k = 0; k < this.max; k++) {
      const i = (this.next + k) % this.max;
      if (!this.live[i]) continue;
      const p = i * 8;
      const age = this.prm[p + 5]! + dt;
      const life = this.prm[p + 6]!;
      if (age >= life) {
        this.live[i] = 0;
        continue;
      }
      this.prm[p + 5] = age;
      const fade = this.prm[p + 7]!;
      const a = Math.min(1, (life - age) / fade);
      const grow = Math.min(1, age / SPREAD);
      const size = this.prm[p + 3]! * (0.55 + 0.45 * (1 - (1 - grow) * (1 - grow)));
      _q.setFromAxisAngle(_y, this.prm[p + 4]!);
      _m.compose(_p.set(this.prm[p]!, this.prm[p + 2]!, this.prm[p + 1]!), _q, _s.set(size, 1, size));
      this.mesh.setMatrixAt(n, _m);
      _c.setRGB(this.col[i * 3]!, this.col[i * 3 + 1]!, this.col[i * 3 + 2]!);
      this.mesh.setColorAt(n, _c);
      this.alpha.setX(n, a);
      this.place.setXYZ(n, this.pic[i * 3]!, this.pic[i * 3 + 1]!, this.pic[i * 3 + 2]!);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
    this.place.needsUpdate = true;
  }

  clear(): void {
    this.live.fill(0);
    this.next = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    const m = this.mesh.material;
    if (m instanceof MeshBasicMaterial) m.alphaMap?.dispose();
    m.dispose();
    this.mesh.dispose();
  }
}
