/**
 * Soft drifting air: cold vapour, breath, the smoke of a small burst. A ring
 * of `max` billboards in one draw call, each a round, ragged puff that swells
 * and thins out over its life. When the ring is full the oldest makes room.
 */
import {
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
} from 'three';
import { Rng } from '../../core/rng';
import { VISION } from '../art/vision';

export interface PuffOptions {
  x: number;
  y: number;
  z: number;
  /** Puffs at quality scale 1. */
  count: number;
  /** How far from the point they start (m), all round it. */
  ring?: number;
  /** Speed outward along the ground, and upward (m/s). */
  out: readonly [number, number];
  up: readonly [number, number];
  life: readonly [number, number];
  /** Radius at the start and at the end (m). */
  size: readonly [number, number];
  color: number;
  opacity: number;
  drag?: number;
  /** Shines by itself (fire): the night does not dim it. */
  lit?: boolean;
}

const SIZE = 64;
/** Numbers kept for one puff. */
const STRIDE = 18;

/** A round puff (alpha), dense in the middle and ragged toward its edge, made of a few octaves of smooth noise. */
function puffTexture(rng: Rng): DataTexture {
  const grids = [4, 8, 16].map((n) => ({ n, v: Array.from({ length: (n + 1) * (n + 1) }, () => rng.next()) }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number): number => {
    let sum = 0;
    let amp = 0.5;
    for (const { n, v } of grids) {
      const [fx, fy] = [x * n, y * n];
      const [ix, iy] = [Math.min(n - 1, Math.floor(fx)), Math.min(n - 1, Math.floor(fy))];
      const [u, w] = [smooth(fx - ix), smooth(fy - iy)];
      const at = (i: number, j: number) => v[j * (n + 1) + i]!;
      sum += amp * ((at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w);
      amp /= 2;
    }
    return sum / 0.875;
  };
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [u, v] = [(x + 0.5) / SIZE, (y + 0.5) / SIZE];
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const body = Math.max(0, 1 - r * r);
      data[(y * SIZE + x) * 4 + 3] = Math.round(255 * Math.min(1, body * body * Math.max(0, noise(u, v) * 1.4 + body * 1.1 - 0.75)));
    }
  }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERTEX = /* glsl */ `
  attribute vec4 at;
  attribute vec4 tint;
  attribute vec2 turn;
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vLit;
  void main() {
    vUv = position.xy + 0.5;
    vTint = tint;
    vLit = turn.y;
    vec2 p = position.xy * 2.0 * at.w;
    float c = cos( turn.x ), s = sin( turn.x );
    vec4 mv = viewMatrix * vec4( at.xyz, 1.0 );
    mv.xy += vec2( c * p.x - s * p.y, s * p.x + c * p.y );
    // A ball, not a card: its near side lies its own radius closer, in front of what stands in its middle.
    mv.z += at.w;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uPuff;
  uniform float uVisionOn;
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vLit;
  void main() {
    float a = texture2D( uPuff, vUv ).a * vTint.a;
    if ( a < 0.004 ) discard;
    gl_FragColor = vec4( vTint.rgb * ( 1.0 - 0.45 * uVisionOn * ( 1.0 - vLit ) ), a );
    #include <colorspace_fragment>
  }
`;

const _c = new Color();

export class Mist {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** Quality multiplier for the counts. */
  scale = 1;
  private readonly at: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly turn: InstancedBufferAttribute;
  private readonly texture: DataTexture;
  /** x, y, z, vx, vy, vz, age, life, size at the start, at the end, opacity, drag, turn, spin, r, g, b, lit */
  private readonly prm: Float32Array;
  private readonly live: Uint8Array;
  private next = 0;

  constructor(
    readonly max: number,
    private readonly rng: Rng = new Rng(0x3157),
  ) {
    const quad = new BufferGeometry();
    quad.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.getAttribute('position'));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(max * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    g.setAttribute('at', (this.at = attr(4)));
    g.setAttribute('tint', (this.tint = attr(4)));
    g.setAttribute('turn', (this.turn = attr(2)));
    g.instanceCount = 0;
    this.texture = puffTexture(rng);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: { uPuff: { value: this.texture }, uVisionOn: VISION.uVisionOn },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.name = 'mist';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.prm = new Float32Array(max * STRIDE);
    this.live = new Uint8Array(max);
  }

  get alive(): number {
    return this.live.reduce((n, l) => n + l, 0);
  }

  puff(o: PuffOptions): void {
    const n = o.count <= 0 ? 0 : Math.max(1, Math.round(o.count * this.scale));
    const r = this.rng;
    _c.setHex(o.color);
    const first = r.next() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      this.live[i] = 1;
      const a = first + ((k + r.range(-0.35, 0.35)) / n) * Math.PI * 2;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const out = r.range(o.out[0], o.out[1]);
      const ring = o.ring ?? 0;
      this.prm.set(
        [
          o.x + dx * ring, o.y, o.z + dz * ring,
          dx * out, r.range(o.up[0], o.up[1]), dz * out,
          0, Math.max(0.05, r.range(o.life[0], o.life[1])),
          o.size[0] * r.range(0.8, 1.2), o.size[1] * r.range(0.8, 1.2),
          o.opacity * r.range(0.75, 1), o.drag ?? 0,
          r.next() * Math.PI * 2, r.range(-0.5, 0.5),
          _c.r, _c.g, _c.b, o.lit ? 1 : 0,
        ],
        i * STRIDE,
      );
    }
  }

  update(dt: number): void {
    const p = this.prm;
    let n = 0;
    for (let k = 0; k < this.max; k++) {
      const i = (this.next + k) % this.max;
      if (!this.live[i]) continue;
      const o = i * STRIDE;
      p[o + 6]! += dt;
      const u = p[o + 6]! / p[o + 7]!;
      if (u >= 1) {
        this.live[i] = 0;
        continue;
      }
      const keep = Math.exp(-p[o + 11]! * dt);
      for (let j = 0; j < 3; j++) {
        p[o + 3 + j]! *= keep;
        p[o + j]! += p[o + 3 + j]! * dt;
      }
      p[o + 12]! += p[o + 13]! * dt;
      const swell = 1 - (1 - u) * (1 - u);
      const fade = Math.min(1, u / 0.12) * (1 - u) * (1 - u * 0.4);
      this.at.setXYZW(n, p[o]!, p[o + 1]!, p[o + 2]!, p[o + 8]! + (p[o + 9]! - p[o + 8]!) * swell);
      this.tint.setXYZW(n, p[o + 14]!, p[o + 15]!, p[o + 16]!, p[o + 10]! * fade);
      this.turn.setXY(n, p[o + 12]!, p[o + 17]!);
      n++;
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) this.at.needsUpdate = this.tint.needsUpdate = this.turn.needsUpdate = true;
  }

  /** Drawn for one frame without a single puff, so that its shader is ready before the first one. */
  warm(): void {
    this.mesh.visible = true;
  }

  clear(): void {
    this.live.fill(0);
    this.next = 0;
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
