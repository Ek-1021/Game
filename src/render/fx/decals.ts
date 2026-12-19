/**
 * Ground stains: zombie blood where they fell and glowing acid puddles where
 * spit landed. A ring of `max` flat splats in one InstancedMesh; a stain
 * holds for its life, fades over its last `fade` seconds and frees its slot.
 * When the ring is full the oldest stain makes room.
 *
 * Fading is per instance: an instanced `decalAlpha` attribute multiplies the
 * fragment alpha (patched into the stock material in onBeforeCompile).
 */
import {
  AdditiveBlending,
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
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { Rng } from '../../core/rng';
import { groundHeightAt } from '../art/ground';
import { radialTexture } from './shared';
import { withVision } from '../art/vision';

export type DecalBlending = 'normal' | 'additive';

/**
 * The outline every stain of a set shares: a lobed splat (blood, acid,
 * soot), a thin ring around a faint disc (where a Tank's fists will land)
 * or radial cracks (where they did).
 */
export type DecalShape = 'splat' | 'ring' | 'crack';

/** Name of the per-instance alpha attribute. */
export const DECAL_ALPHA = 'decalAlpha';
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

/**
 * Irregular splat of radius ~0.5 lying in XZ, facing up: a lobed outline plus
 * a few satellite droplets. UVs map XZ onto [0, 1] for the soft glow mask.
 */
function splatGeometry(rng: Rng): BufferGeometry {
  const pos: number[] = [];
  const fan = (cx: number, cz: number, r: number, sides: number, jag: number) => {
    const ring: [number, number][] = [];
    const turn = rng.next() * Math.PI * 2;
    for (let i = 0; i < sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2;
      const rr = r * (1 - jag + rng.next() * jag * 2);
      ring.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]);
    }
    for (let i = 0; i < sides; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % sides]!;
      // Counter-clockwise seen from above so the face points up.
      pos.push(cx, 0, cz, b[0], 0, b[1], a[0], 0, a[1]);
    }
  };
  fan(0, 0, 0.36, 11, 0.32);
  for (let i = 0; i < 5; i++) {
    const a = rng.next() * Math.PI * 2;
    const d = rng.range(0.3, 0.46);
    fan(Math.cos(a) * d, Math.sin(a) * d, rng.range(0.03, 0.07), 5, 0.2);
  }
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i]! + 0.5, pos[i + 2]! + 0.5);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Pushes one upward-facing triangle (counter-clockwise seen from above). */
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
    upTri(pos, c0 * inner, s0 * inner, c1 * 0.5, s1 * 0.5, c0 * 0.5, s0 * 0.5);
    upTri(pos, c0 * inner, s0 * inner, c1 * inner, s1 * inner, c1 * 0.5, s1 * 0.5);
    for (let k = 0; k < 6; k++) uv.push(0.5, 0.5);
    // the faint disc inside it
    upTri(pos, 0, 0, c1 * inner, s1 * inner, c0 * inner, s0 * inner);
    for (let k = 0; k < 3; k++) uv.push(discUv[0]!, discUv[1]!);
  }
  return flatGeometry(pos, uv);
}

/**
 * Cracks spreading from a shattered centre to radius ~0.5 in XZ: a jagged
 * hole, then tapering cracks that zigzag outward and fork once or twice.
 */
function crackGeometry(rng: Rng): BufferGeometry {
  const pos: number[] = [];
  /** A crack from (x, z) heading `a`, `len` long, `w` wide at its root, tapering to a point. */
  const crack = (x: number, z: number, a: number, len: number, w: number, depth: number): void => {
    const steps = 3;
    let px = x;
    let pz = z;
    let dir = a;
    let width = w;
    for (let i = 0; i < steps; i++) {
      dir += rng.range(-0.45, 0.45);
      const seg = len / steps;
      const nx = px + Math.cos(dir) * seg;
      const nz = pz + Math.sin(dir) * seg;
      const next = width * (1 - (i + 1) / (steps + 0.4));
      const ox = -Math.sin(dir);
      const oz = Math.cos(dir);
      upTri(pos, px - ox * width, pz - oz * width, nx - ox * next, nz - oz * next, px + ox * width, pz + oz * width);
      upTri(pos, px + ox * width, pz + oz * width, nx - ox * next, nz - oz * next, nx + ox * next, nz + oz * next);
      if (depth > 0 && i === 1 && rng.next() < 0.7) {
        const side = rng.next() < 0.5 ? -1 : 1;
        crack(nx, nz, dir + side * rng.range(0.5, 0.9), len * 0.45, next * 0.8, depth - 1);
      }
      px = nx;
      pz = nz;
      width = next;
    }
  };
  // the shattered centre
  const hole = 9;
  const turn = rng.next() * Math.PI * 2;
  const ring: [number, number][] = [];
  for (let i = 0; i < hole; i++) {
    const a = turn + (i / hole) * Math.PI * 2;
    const r = rng.range(0.07, 0.13);
    ring.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i < hole; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % hole]!;
    upTri(pos, 0, 0, b[0], b[1], a[0], a[1]);
  }
  const arms = 8;
  for (let i = 0; i < arms; i++) {
    const a = turn + ((i + rng.range(-0.3, 0.3)) / arms) * Math.PI * 2;
    crack(Math.cos(a) * 0.08, Math.sin(a) * 0.08, a, rng.range(0.32, 0.42), rng.range(0.022, 0.032), 1);
  }
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i]! + 0.5, pos[i + 2]! + 0.5);
  return flatGeometry(pos, uv);
}

/** Adds `decalAlpha` to a stock material's shaders. */
function patchAlpha(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float ${DECAL_ALPHA};\nvarying float vDecalAlpha;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvDecalAlpha = ${DECAL_ALPHA};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vDecalAlpha;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vDecalAlpha;');
}

export class Decals {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial | MeshBasicMaterial>;
  private readonly alpha: InstancedBufferAttribute;
  /** x, z, y, size, rotation, age, life, fade per slot */
  private readonly prm: Float32Array;
  private readonly col: Float32Array;
  private readonly live: Uint8Array;
  private next = 0;

  constructor(
    readonly max: number,
    blending: DecalBlending,
    private readonly rng: Rng = new Rng(0xdeca1),
    shape: DecalShape = 'splat',
  ) {
    this.prm = new Float32Array(max * 8);
    this.col = new Float32Array(max * 3);
    this.live = new Uint8Array(max);
    const geo = shape === 'ring' ? ringGeometry() : shape === 'crack' ? crackGeometry(rng) : splatGeometry(rng);
    this.alpha = new InstancedBufferAttribute(new Float32Array(max), 1);
    this.alpha.setUsage(DynamicDrawUsage);
    geo.setAttribute(DECAL_ALPHA, this.alpha);
    const common = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const mat =
      blending === 'additive'
        ? new MeshBasicMaterial({ ...common, alphaMap: radialTexture(1.2), blending: AdditiveBlending, fog: false, toneMapped: false })
        : new MeshLambertMaterial({ ...common });
    mat.onBeforeCompile = patchAlpha;
    mat.customProgramCacheKey = () => 'decal-alpha';
    // Blood and scorch are lit like the ground, so the night's dark covers them; a glow shines through it.
    if (blending !== 'additive') withVision(mat);
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    this.mesh.name = `decals:${blending}:${shape}`;
  }

  /**
   * Lays a stain of diameter `size` at (x, z) that lasts `life` s, fading over
   * its last `fade` s. Returns its slot, for remove().
   */
  add(x: number, z: number, size: number, color: number, life: number, fade: number): number {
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
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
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
