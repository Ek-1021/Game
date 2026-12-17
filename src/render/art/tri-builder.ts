/**
 * Accumulates raw triangles with per-vertex colour into a toolkit geometry
 * (non-indexed, face normals, colour, glow). Used where the primitives in
 * geo.ts do not fit: ground tiles, painted decals, gradient contact shadows.
 */
import { BufferGeometry, type Color, Float32BufferAttribute, Vector3 } from 'three';
import { computeFlatNormals, linear, type Pt2, type Vec3 } from './geo';

export type { Pt2 };

export class TriBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly glw: number[] = [];

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** One triangle; corners counter-clockwise seen from the side it faces. */
  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    ca: Color, cb: Color = ca, cc: Color = ca, glow = 0,
  ): void {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    this.glw.push(glow, glow, glow);
  }

  /** Horizontal rectangle facing up at height y. */
  rect(x0: number, z0: number, x1: number, z1: number, y: number, color: number | Color, glow = 0): void {
    const c = typeof color === 'number' ? linear(color) : color;
    this.tri(x0, y, z0, x0, y, z1, x1, y, z1, c, c, c, glow);
    this.tri(x0, y, z0, x1, y, z1, x1, y, z0, c, c, c, glow);
  }

  /**
   * Horizontal rectangle with a colour per corner (x0z0, x0z1, x1z1, x1z0):
   * smooth gradients such as contact shadows that fade into the ground.
   */
  rectGradient(x0: number, z0: number, x1: number, z1: number, y: number, c00: Color, c01: Color, c11: Color, c10: Color): void {
    this.tri(x0, y, z0, x0, y, z1, x1, y, z1, c00, c01, c11);
    this.tri(x0, y, z0, x1, y, z1, x1, y, z0, c00, c11, c10);
  }

  /** Convex polygon (x, z) facing up, fanned from its first point. */
  poly(points: readonly Pt2[], y: number, color: number | Color, glow = 0): void {
    const c = typeof color === 'number' ? linear(color) : color;
    const [x0, z0] = points[0]!;
    for (let i = 1; i < points.length - 1; i++) {
      const [x1, z1] = points[i]!;
      const [x2, z2] = points[i + 1]!;
      // Orient each fan triangle upward whatever the input order.
      const up = (x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0) < 0;
      if (up) this.tri(x0, y, z0, x1, y, z1, x2, y, z2, c, c, c, glow);
      else this.tri(x0, y, z0, x2, y, z2, x1, y, z1, c, c, c, glow);
    }
  }

  /** A flat ribbon of `width` along a polyline (cracks, lines), facing up. */
  ribbon(points: readonly Pt2[], width: number | ((t: number) => number), y: number, color: number | Color): void {
    const c = typeof color === 'number' ? linear(color) : color;
    const w = typeof width === 'number' ? () => width : width;
    const side = (i: number): [number, number, number, number] => {
      const [px, pz] = points[Math.max(0, i - 1)]!;
      const [nx, nz] = points[Math.min(points.length - 1, i + 1)]!;
      let dx = nx - px;
      let dz = nz - pz;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const half = w(i / (points.length - 1)) / 2;
      const [x, z] = points[i]!;
      return [x - dz * half, z + dx * half, x + dz * half, z - dx * half];
    };
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az, bx, bz] = side(i);
      const [cx, cz, dx, dz] = side(i + 1);
      this.quadUp(ax, az, bx, bz, dx, dz, cx, cz, y, c);
    }
  }

  /** Vertical wall quad from (x0,z0) to (x1,z1) between heights y0 and y1, facing its left side. */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number | Color): void {
    const c = typeof color === 'number' ? linear(color) : color;
    this.tri(x0, y0, z0, x1, y0, z1, x1, y1, z1, c);
    this.tri(x0, y0, z0, x1, y1, z1, x0, y1, z0, c);
  }

  /**
   * Planar quad a-b-c-d in 3D, wound so it faces `outward`. Window panes,
   * painted stripes and seams laid a hair in front of a surface.
   */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, outward: Vec3, color: number | Color, glow = 0): void {
    const col = typeof color === 'number' ? linear(color) : color;
    this.quadColors(a, b, c, d, outward, col, col, col, col, glow);
  }

  /** Like quad(), with a colour per corner (gradients such as baked ground darkening). */
  quadColors(a: Vec3, b: Vec3, c: Vec3, d: Vec3, outward: Vec3, ca: Color, cb: Color, cc: Color, cd: Color, glow = 0): void {
    const n = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    const flip = n.x * outward[0] + n.y * outward[1] + n.z * outward[2] < 0;
    const [p, q, r, s] = flip ? [a, d, c, b] : [a, b, c, d];
    const [cp, cq, cr, cs] = flip ? [ca, cd, cc, cb] : [ca, cb, cc, cd];
    this.tri(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2], cp, cq, cr, glow);
    this.tri(p[0], p[1], p[2], r[0], r[1], r[2], s[0], s[1], s[2], cp, cr, cs, glow);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new Float32BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('glow', new Float32BufferAttribute(new Float32Array(this.glw), 1));
    g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(this.pos.length), 3));
    computeFlatNormals(g);
    return g;
  }

  /** Quad a-b-c-d (any winding) laid flat and turned to face up. */
  private quadUp(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, y: number, c: Color): void {
    const pts: Pt2[] = [
      [ax, az],
      [bx, bz],
      [cx, cz],
      [dx, dz],
    ];
    this.poly(pts, y, c);
  }
}
