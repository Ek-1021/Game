/**
 * Collects the city's textured geometry: indexed triangles whose corners hold
 * a texture coordinate, which layers of the city's texture array they show and
 * a tint. 32 bytes a corner.
 *
 *   position  3 × float32  metres, chunk space
 *   normal    4 × int8
 *   tint      4 × uint8    colour multiplier, stored as its square root; the 4th is wetness (ground), opacity (marks) or shade
 *   uv        2 × float32  in pictures of layer A
 *   surf      4 × uint8    layer A, layer B (ground) or what opens it (the rest, see cutaway.ts), share of B (0..255), glow (0..255)
 */
import { BufferAttribute, BufferGeometry } from 'three';
import type { Vec3 } from '../art/geo';
import { cutCode, type CutPart } from './cutaway';
import type { KitPiece } from './kit';
import { isPainted, type Picture, sizeOf } from './pictures';
import { intoStrips } from './strips';

export type Tint = readonly [number, number, number];
export const WHITE: Tint = [1, 1, 1];

export const shade = (t: Tint, k: number): Tint => [t[0] * k, t[1] * k, t[2] * k];
export const blend = (a: Tint, b: Tint, k: number): Tint => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
const root = (v: number): number => byte(Math.sqrt(Math.max(0, v)));

/** A corner's look beyond its place. */
export interface Skin {
  layer: number;
  tint?: Tint;
  /** A tint for each corner, in the order the corners are given. */
  tints?: readonly Tint[];
  glow?: number;
  /** Wetness of the ground, or a mark's opacity (1 by default for marks). */
  extra?: number;
  /** Buildings and marks: 1 for what lies inside a room, out of the lamps' reach. */
  indoors?: number;
}

/** Where a kit piece goes. */
export interface Placing {
  x: number;
  y: number;
  z: number;
  /** Turn about the vertical (rad). */
  yaw?: number;
  /** Tips the piece towards its front (rad). */
  tip?: number;
  scale?: number | readonly [number, number, number];
  tint?: Tint;
  /** Tint of the part of the piece meant to take one (an awning's cloth, a broken wall's plaster). */
  cloth?: Tint;
  /** Layer for that part instead of its own. */
  clothLayer?: number;
  indoors?: number;
  glow?: number;
}

/** Typed array that grows. */
class Pile<T extends Float32Array | Uint8Array | Int8Array | Uint32Array> {
  n = 0;
  constructor(public a: T) {}
  room(k: number): void {
    if (this.n + k <= this.a.length) return;
    const bigger = new (this.a.constructor as new (n: number) => T)(Math.max(this.a.length * 2, this.n + k));
    bigger.set(this.a);
    this.a = bigger;
  }
  cut(): T {
    return this.a.slice(0, this.n) as T;
  }
}

export class MeshBuilder {
  private readonly pos = new Pile(new Float32Array(3 << 12));
  private readonly nrm = new Pile(new Int8Array(4 << 12));
  private readonly col = new Pile(new Uint8Array(4 << 12));
  private readonly tex = new Pile(new Float32Array(2 << 12));
  private readonly srf = new Pile(new Uint8Array(4 << 12));
  private readonly idx = new Pile(new Uint32Array(3 << 12));
  /** The triangles of the shadow map: the same walls, but coarser pieces. */
  private readonly shd = new Pile(new Uint32Array(3 << 10));
  /** Where the thing being built stands (its own centre on the ground): place, turn about the vertical, size. */
  private at = { x: 0, y: 0, z: 0, cos: 1, sin: 0, scale: 1 };

  stand(x: number, y: number, z: number, yaw = 0, scale = 1): void {
    this.at = { x, y, z, cos: Math.cos(yaw), sin: Math.sin(yaw), scale };
  }

  /** The thing being built, among those of its chunk that can be opened (0: none), and which part of it. */
  slot = 0;
  part: CutPart = 'shell';

  /**
   * `opens`: faces say what opens them (cutaway.ts) where the ground's name their second surface.
   * `casts`: it throws shadows, and keeps the triangles for them behind those of the picture (strips.ts).
   */
  constructor(
    private readonly opens = false,
    private readonly casts = false,
  ) {}

  /** The second byte of `surf` for a face or piece that starts at height `y0`. */
  private second(layer: number, y0: number): number {
    return this.opens ? cutCode(this.slot, this.part, y0) : layer;
  }

  get vertices(): number {
    return this.pos.n / 3;
  }

  get triangles(): number {
    return this.idx.n / 3;
  }

  vertex(x: number, y: number, z: number, n: Vec3, u: number, v: number, tint: Tint, extra: number, a: number, b = a, share = 0, glow = 0): number {
    const i = this.vertices;
    const { pos, nrm, col, tex, srf } = this;
    pos.room(3);
    nrm.room(4);
    col.room(4);
    tex.room(2);
    srf.room(4);
    const { at } = this;
    pos.a[pos.n++] = at.x + (x * at.cos + z * at.sin) * at.scale;
    pos.a[pos.n++] = at.y + y * at.scale;
    pos.a[pos.n++] = at.z + (z * at.cos - x * at.sin) * at.scale;
    nrm.a[nrm.n++] = Math.round((n[0] * at.cos + n[2] * at.sin) * 127);
    nrm.a[nrm.n++] = Math.round(n[1] * 127);
    nrm.a[nrm.n++] = Math.round((n[2] * at.cos - n[0] * at.sin) * 127);
    nrm.a[nrm.n++] = 0;
    col.a[col.n++] = root(tint[0]);
    col.a[col.n++] = root(tint[1]);
    col.a[col.n++] = root(tint[2]);
    col.a[col.n++] = byte(extra);
    tex.a[tex.n++] = u;
    tex.a[tex.n++] = v;
    srf.a[srf.n++] = a;
    srf.a[srf.n++] = b;
    srf.a[srf.n++] = byte(share);
    srf.a[srf.n++] = byte(glow);
    return i;
  }

  /** Corners counter-clockwise seen from the side they face. */
  tri(a: number, b: number, c: number): void {
    for (const list of this.casts ? [this.idx, this.shd] : [this.idx]) {
      list.room(3);
      list.a[list.n++] = a;
      list.a[list.n++] = b;
      list.a[list.n++] = c;
    }
  }

  /** Four corners around a quad facing `n` (wound to face it, whichever way they are given), each with its texture coordinate. */
  quad(p: readonly [Vec3, Vec3, Vec3, Vec3], n: Vec3, uv: readonly (readonly [number, number])[], s: Skin): void {
    const [a, b, , d] = p;
    const cx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
    const cy = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
    const cz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const second = this.second(s.layer, Math.min(...p.map((q) => q[1])));
    const i = p.map((q, k) => this.vertex(q[0], q[1], q[2], n, uv[k]![0], uv[k]![1], s.tints?.[k] ?? s.tint ?? WHITE, s.extra ?? 1, s.layer, second, s.indoors ?? 0, s.glow ?? 0));
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) {
      this.tri(i[0]!, i[1]!, i[2]!);
      this.tri(i[0]!, i[2]!, i[3]!);
    } else {
      this.tri(i[0]!, i[2]!, i[1]!);
      this.tri(i[0]!, i[3]!, i[2]!);
    }
  }

  /** A flat quad of a repeating surface, in true scale: u along `right`, v along `down` (unit vectors in its plane), from `from`. */
  sheet(p: readonly [Vec3, Vec3, Vec3, Vec3], n: Vec3, right: Vec3, down: Vec3, s: Skin, shift: readonly [number, number] = [0, 0]): void {
    const k = 1 / sizeOf(s.layer);
    const uv = p.map((q) => [(q[0] * right[0] + q[1] * right[1] + q[2] * right[2] + shift[0]) * k, (q[0] * down[0] + q[1] * down[1] + q[2] * down[2] + shift[1]) * k] as const);
    this.quad(p, n, uv, s);
  }

  /** A level rectangle facing up, textured from above (u east, v south). */
  floor(x0: number, z0: number, x1: number, z1: number, y: number, s: Skin, shift: readonly [number, number] = [0, 0], up = true): void {
    this.sheet([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, up ? 1 : -1, 0], [1, 0, 0], [0, 0, 1], s, shift);
  }

  /** One picture of a page, laid on a quad given as top-left, top-right, bottom-right, bottom-left. */
  picture(p: readonly [Vec3, Vec3, Vec3, Vec3], n: Vec3, pic: Picture, s: Omit<Skin, 'layer'> = {}, mirror = false): void {
    const [l, r] = mirror ? [pic.u1, pic.u0] : [pic.u0, pic.u1];
    this.quad(p, n, [[l, pic.v0], [r, pic.v0], [r, pic.v1], [l, pic.v1]], { ...s, layer: pic.layer });
  }

  /** A picture lying on the ground at (x, z), turned by `yaw`. */
  lay(pic: Picture, x: number, z: number, y: number, yaw: number, s: Omit<Skin, 'layer'> & { scale?: number; w?: number; h?: number } = {}, mirror = false): void {
    const k = s.scale ?? 1;
    const hw = ((s.w ?? pic.w) / 2) * k;
    const hh = ((s.h ?? pic.h) / 2) * k;
    const c = Math.cos(yaw);
    const q = Math.sin(yaw);
    const at = (u: number, v: number): Vec3 => [x + u * c + v * q, y, z - u * q + v * c];
    this.picture([at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)], [0, 1, 0], pic, s, mirror);
  }

  /** A box with bevel-free edges; faces listed in `skip` ('-y' …) are left out. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Skin, skip = ''): void {
    const X: Vec3 = [1, 0, 0];
    const D: Vec3 = [0, -1, 0];
    const Z: Vec3 = [0, 0, 1];
    if (!skip.includes('+y')) this.sheet([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], X, Z, s);
    if (!skip.includes('-y')) this.sheet([[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], [0, -1, 0], X, Z, s);
    if (!skip.includes('+z')) this.sheet([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], X, D, s);
    if (!skip.includes('-z')) this.sheet([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], X, D, s);
    if (!skip.includes('+x')) this.sheet([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], Z, D, s);
    if (!skip.includes('-x')) this.sheet([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], Z, D, s);
  }

  /** Copies a piece of the kit in. */
  piece(piece: KitPiece, at: Placing): void {
    const kit = piece.data;
    const [sx, sy, sz] = typeof at.scale === 'object' ? at.scale : [at.scale ?? 1, at.scale ?? 1, at.scale ?? 1];
    const yaw = at.yaw ?? 0;
    const c = Math.cos(yaw);
    const q = Math.sin(yaw);
    const tc = Math.cos(at.tip ?? 0);
    const ts = Math.sin(at.tip ?? 0);
    const tint = at.tint ?? WHITE;
    // A tree's leaves carry their turn to go (cutaway.ts).
    const leafy = this.part === 'leaf' && this.slot > 0;
    const first = this.vertices;
    // (a tipped piece reaches down by as much as it is deep)
    const lowest = at.y + piece.min[1] * sy - Math.abs(ts) * Math.max(-piece.min[2], piece.max[2]) * sz;
    const n: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < piece.count; k++) {
      const i = piece.first + k;
      const X = kit.position[i * 4]! * kit.scale * sx;
      const Y0 = kit.position[i * 4 + 1]! * kit.scale * sy;
      const Z0 = kit.position[i * 4 + 2]! * kit.scale * sz;
      const Y = Y0 * tc - Z0 * ts;
      const Z = Y0 * ts + Z0 * tc;
      const nx = kit.normal[i * 4]! / 127 / sx;
      const n1 = kit.normal[i * 4 + 1]! / 127 / sy;
      const n2 = kit.normal[i * 4 + 2]! / 127 / sz;
      const ny = n1 * tc - n2 * ts;
      const nz = n1 * ts + n2 * tc;
      const len = Math.hypot(nx, ny, nz) || 1;
      n[0] = (nx * c + nz * q) / len;
      n[1] = ny / len;
      n[2] = (nz * c - nx * q) / len;
      const dyed = piece.cloth.some(([a, m]) => k >= a && k < a + m);
      const t = dyed && at.cloth ? at.cloth : tint;
      const own = kit.colour[i * 4 + 3]!;
      const layer = dyed && at.clothLayer !== undefined ? at.clothLayer : own;
      const m = kit.uvScale / sizeOf(layer);
      const c2 = (o: number) => (kit.colour[i * 4 + o]! / 255) ** 2;
      // On a painted picture the colour goes only where the paint is, so the shade is told apart from it.
      const [look, shade]: [Tint, number] = isPainted(layer) ? [t, c2(1)] : [[c2(0) * t[0], c2(1) * t[1], c2(2) * t[2]], 1];
      this.vertex(at.x + X * c + Z * q, at.y + Y, at.z + Z * c - X * q, n, kit.uv[i * 2]! * m, kit.uv[i * 2 + 1]! * m, look, shade, layer, this.second(layer, lowest), at.indoors ?? 0, leafy ? kit.normal[i * 4 + 3]! / 127 : (at.glow ?? 0));
    }
    // A piece mirrored by a negative scale is wound the other way round.
    const flip = sx * sy * sz < 0 ? 1 : 0;
    const copy = (list: Pile<Uint32Array>, from: number, n: number) => {
      list.room(n);
      for (let k = from; k < from + n; k += 3) {
        list.a[list.n++] = kit.index[k]! + first;
        list.a[list.n++] = kit.index[k + 1 + flip]! + first;
        list.a[list.n++] = kit.index[k + 2 - flip]! + first;
      }
    };
    copy(this.idx, piece.firstIndex, piece.indices);
    // (what stands in a room is in the shadow of the house)
    if (this.casts && !at.indoors) copy(this.shd, piece.firstShade, piece.shades);
  }

  /** What casts is drawn in strips (strips.ts): its index holds the picture's triangles, then the shadows'. */
  build(): BufferGeometry {
    const g = new BufferGeometry();
    const index = new Uint32Array(this.idx.n + this.shd.n);
    index.set(this.idx.cut());
    index.set(this.shd.cut(), this.idx.n);
    g.setAttribute('position', new BufferAttribute(this.pos.cut(), 3));
    g.setAttribute('normal', new BufferAttribute(this.nrm.cut(), 4, true));
    g.setAttribute('tint', new BufferAttribute(this.col.cut(), 4, true));
    g.setAttribute('uv', new BufferAttribute(this.tex.cut(), 2));
    g.setAttribute('surf', new BufferAttribute(this.srf.cut(), 4));
    g.setIndex(new BufferAttribute(this.vertices > 65535 ? index : new Uint16Array(index), 1));
    if (this.casts) intoStrips(g, this.shd.n);
    return g;
  }
}
