/**
 * Low-poly modelling toolkit. Every model in the game is built from these
 * calls, so they share one contract:
 *
 *   - non-indexed (each triangle owns its three vertices → crisp flat faces)
 *   - attributes: position (3), normal (3, = face normal), color (3, linear),
 *     glow (1, 0..1 — emissive amount, read by createFlatMaterial)
 *   - closed primitives are wound counter-clockwise seen from outside
 *   - centred on the origin unless the function says otherwise
 *
 * Shapes are deliberately not boxes: chamfered edges, tapered limbs and
 * hulls give readable, hand-made silhouettes at a low triangle count.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Path,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import type { Rng } from '../../core/rng';

export type Vec3 = readonly [number, number, number];
export type Pt2 = readonly [number, number];

const EPS_AREA = 1e-10;

// ── core helpers ──────────────────────────────────────────────────────────

const colorCache = new Map<number, Color>();
/** sRGB hex → linear working-space colour (cached). */
export function linear(hex: number): Color {
  let c = colorCache.get(hex);
  if (!c) {
    c = new Color(hex);
    colorCache.set(hex, c);
  }
  return c;
}

export function triCount(geo: BufferGeometry): number {
  return geo.getAttribute('position').count / 3;
}

/** Recompute every vertex normal as its triangle's face normal. */
export function computeFlatNormals(geo: BufferGeometry): void {
  const pos = geo.getAttribute('position');
  let nrm = geo.getAttribute('normal') as BufferAttribute | undefined;
  if (!nrm || nrm.count !== pos.count) {
    nrm = new Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('normal', nrm);
  }
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    c.sub(b);
    b.sub(a);
    b.cross(c).normalize();
    for (let k = 0; k < 3; k++) nrm.setXYZ(i + k, b.x, b.y, b.z);
  }
  nrm.needsUpdate = true;
}

function flipWinding(geo: BufferGeometry): void {
  for (const name of ['position', 'color', 'glow', 'normal']) {
    const attr = geo.getAttribute(name);
    if (!attr) continue;
    const arr = attr.array;
    const s = attr.itemSize;
    for (let i = 0; i < attr.count; i += 3) {
      // swap vertex 1 and vertex 2 of each triangle
      for (let k = 0; k < s; k++) {
        const i1 = (i + 1) * s + k;
        const i2 = (i + 2) * s + k;
        const t = arr[i1]!;
        arr[i1] = arr[i2]!;
        arr[i2] = t;
      }
    }
    attr.needsUpdate = true;
  }
}

/** Signed volume (divergence theorem); positive when a closed mesh faces outward. */
function signedVolume(geo: BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let v = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    v += a.dot(b.cross(c));
  }
  return v / 6;
}

/**
 * Turn any three.js geometry into the toolkit contract: non-indexed,
 * degenerate triangles dropped, outward winding, face normals, flat colour.
 */
export function finish(src: BufferGeometry, color: number, closed = true): BufferGeometry {
  const flat = src.index ? src.toNonIndexed() : src;
  const p = flat.getAttribute('position');
  const kept: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const area = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).lengthSq();
    if (area < EPS_AREA) continue;
    kept.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  if (flat !== src) flat.dispose();
  src.dispose();

  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(new Float32Array(kept), 3));
  const n = kept.length / 3;
  const col = new Float32Array(n * 3);
  const lc = linear(color);
  for (let i = 0; i < n; i++) {
    col[i * 3] = lc.r;
    col[i * 3 + 1] = lc.g;
    col[i * 3 + 2] = lc.b;
  }
  out.setAttribute('color', new Float32BufferAttribute(col, 3));
  out.setAttribute('glow', new Float32BufferAttribute(new Float32Array(n), 1));
  if (closed && signedVolume(out) < 0) flipWinding(out);
  computeFlatNormals(out);
  return out;
}

function dedupe(points: Vec3[]): Vector3[] {
  const seen = new Set<string>();
  const out: Vector3[] = [];
  for (const [x, y, z] of points) {
    const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(new Vector3(x, y, z));
  }
  return out;
}

// ── primitives ────────────────────────────────────────────────────────────

/** Convex hull of a point cloud. Good for rocks, rubble, skulls, hands. */
export function hull(points: Vec3[], color: number): BufferGeometry {
  return finish(new ConvexGeometry(dedupe(points)), color);
}

/**
 * Box from y = -h/2 (half extents wBot/2 × dBot/2) to y = +h/2 (wTop/2 × dTop/2)
 * with every edge cut by a 45°-ish chamfer of size `bevel`.
 */
export function taperBox(
  wTop: number,
  dTop: number,
  wBot: number,
  dBot: number,
  h: number,
  bevel: number,
  color: number,
): BufferGeometry {
  const minSide = Math.min(wTop, dTop, wBot, dBot, h);
  const b = Math.max(0, Math.min(bevel, minSide / 2 - 1e-4));
  const hy = h / 2;
  const pts: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        // The straight sides run between the two bevel rings and carry the
        // exact top / bottom extents; each cap is that ring inset by `b`.
        const ws = (sy > 0 ? wTop : wBot) / 2;
        const ds = (sy > 0 ? dTop : dBot) / 2;
        const sideY = sy * (hy - b);
        pts.push([sx * (ws - b), sy * hy, sz * (ds - b)]);
        pts.push([sx * ws, sideY, sz * (ds - b)]);
        pts.push([sx * (ws - b), sideY, sz * ds]);
      }
    }
  }
  return hull(pts, color);
}

/** Box w × h × d centred on the origin with chamfered edges. */
export function chamferBox(w: number, h: number, d: number, bevel: number, color: number): BufferGeometry {
  return taperBox(w, d, w, d, h, bevel, color);
}

/**
 * Regular prism / frustum along Y with `sides` faces. rTop = 0 gives a cone.
 * Faces (not corners) point along ±X/±Z when sides is a multiple of 4.
 */
export function prism(sides: number, rTop: number, rBot: number, h: number, color: number): BufferGeometry {
  const pts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const cx = Math.cos(a);
    const sz = Math.sin(a);
    pts.push([cx * rBot, -h / 2, sz * rBot]);
    pts.push([cx * rTop, h / 2, sz * rTop]);
  }
  if (rTop <= 0) pts.push([0, h / 2, 0]);
  if (rBot <= 0) pts.push([0, -h / 2, 0]);
  return hull(pts, color);
}

/**
 * Profile [radius, y] revolved around Y with `segments` facets. Start and end
 * the profile on the axis (radius 0) for a closed solid; it may be concave.
 */
export function lathe(points: Pt2[], segments: number, color: number, phiStart = Math.PI / segments): BufferGeometry {
  const profile = points.map(([r, y]) => new Vector2(Math.max(0, r), y));
  return finish(new LatheGeometry(profile, segments, phiStart), color);
}

/**
 * Faceted ellipsoid (radii rx, ry, rz) centred on the origin: `segments`
 * around Y, `rings` from pole to pole. Heads, joints, sacs, hands.
 */
export function ellipsoid(rx: number, ry: number, rz: number, segments: number, rings: number, color: number): BufferGeometry {
  const pts: Pt2[] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (Math.PI * i) / rings;
    pts.push([Math.sin(a), -Math.cos(a)]);
  }
  const g = lathe(pts, segments, color);
  return place(g, { scale: [rx, ry, rz] });
}

const _up = new Vector3(0, 1, 0);

/**
 * A limb between two points: a `sides`-faceted frustum, radius rFrom at
 * `from` and rTo at `to`. `squash` < 1 flattens it front-to-back (z/x of
 * the cross-section before orientation), `twist` turns it about its axis.
 */
export function limb(
  from: Vec3,
  to: Vec3,
  rFrom: number,
  rTo: number,
  sides: number,
  color: number,
  squash = 1,
  twist = 0,
): BufferGeometry {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  const g = prism(sides, rTo, rFrom, len, color);
  place(g, { rot: [0, twist, 0], scale: [1, 1, squash] });
  const q = new Quaternion().setFromUnitVectors(_up, dir.normalize());
  const m = new Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new Vector3(1, 1, 1));
  return transform(g, m);
}

/**
 * 2D outline in the XY plane (any orientation, may be concave) extruded
 * along Z, centred on z = 0. `bevel` chamfers the front and back rims
 * without growing the outline. `holes` are cut-outs (e.g. a trigger guard).
 */
export function extrudeProfile(
  points: Pt2[],
  depth: number,
  bevel: number,
  color: number,
  holes: Pt2[][] = [],
): BufferGeometry {
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  for (const hole of holes) shape.holes.push(new Path(hole.map(([x, y]) => new Vector2(x, y))));
  const b = Math.max(0, Math.min(bevel, depth / 2 - 1e-4));
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, depth - 2 * b),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 1,
    curveSegments: 1,
  });
  g.deleteAttribute('uv');
  g.computeBoundingBox();
  const box = g.boundingBox!;
  g.translate(0, 0, -(box.min.z + box.max.z) / 2);
  return finish(g, color);
}

// ── operations (mutate and return the same geometry unless noted) ─────────

export interface Placement {
  pos?: Vec3;
  /** Euler XYZ, radians. */
  rot?: Vec3;
  scale?: number | Vec3;
}

export function place(geo: BufferGeometry, { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 }: Placement): BufferGeometry {
  const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
  const m = new Matrix4().compose(
    new Vector3(...pos),
    new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2], 'XYZ')),
    s,
  );
  geo.getAttribute('position').applyMatrix4(m);
  geo.getAttribute('position').needsUpdate = true;
  if (m.determinant() < 0) flipWinding(geo);
  computeFlatNormals(geo);
  return geo;
}

/** Apply any matrix (keeps outward winding under mirroring). */
export function transform(geo: BufferGeometry, m: Matrix4): BufferGeometry {
  geo.getAttribute('position').applyMatrix4(m);
  geo.getAttribute('position').needsUpdate = true;
  if (m.determinant() < 0) flipWinding(geo);
  computeFlatNormals(geo);
  return geo;
}

/** A mirrored copy across the YZ plane (x → -x). The input is not changed. */
export function mirrorX(geo: BufferGeometry): BufferGeometry {
  return place(geo.clone(), { scale: [-1, 1, 1] });
}

/**
 * Random displacement per distinct corner position, so neighbouring faces
 * move together and the surface never cracks. Breaks up machine-perfect
 * edges on rubble, rotting flesh, torn cloth.
 */
export function jitter(geo: BufferGeometry, amount: number | Vec3, rng: Rng): BufferGeometry {
  const [ax, ay, az] = typeof amount === 'number' ? [amount, amount, amount] : amount;
  const pos = geo.getAttribute('position');
  const offsets = new Map<string, Vec3>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    let o = offsets.get(key);
    if (!o) {
      o = [rng.range(-ax, ax), rng.range(-ay, ay), rng.range(-az, az)];
      offsets.set(key, o);
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  pos.needsUpdate = true;
  computeFlatNormals(geo);
  return geo;
}

export type TrianglePredicate = (centre: Vector3, normal: Vector3, triangle: number) => boolean;

function eachTriangle(geo: BufferGeometry, fn: (i: number, centre: Vector3, normal: Vector3) => void): void {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const centre = new Vector3();
  const v = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    centre.fromBufferAttribute(pos, i);
    centre.add(v.fromBufferAttribute(pos, i + 1));
    centre.add(v.fromBufferAttribute(pos, i + 2));
    centre.divideScalar(3);
    n.fromBufferAttribute(nrm, i);
    fn(i, centre, n);
  }
}

/** Recolour (and optionally make glow) the triangles the predicate selects. */
export function paint(geo: BufferGeometry, predicate: TrianglePredicate, color: number, glowAmount?: number): BufferGeometry {
  const col = geo.getAttribute('color');
  const glw = geo.getAttribute('glow');
  const lc = linear(color);
  eachTriangle(geo, (i, centre, normal) => {
    if (!predicate(centre, normal, i / 3)) return;
    for (let k = 0; k < 3; k++) {
      col.setXYZ(i + k, lc.r, lc.g, lc.b);
      if (glowAmount !== undefined) glw.setX(i + k, glowAmount);
    }
  });
  col.needsUpdate = true;
  glw.needsUpdate = true;
  return geo;
}

/** Set the emissive amount for the whole geometry (or the selected triangles). */
export function glow(geo: BufferGeometry, amount: number, predicate?: TrianglePredicate): BufferGeometry {
  const glw = geo.getAttribute('glow');
  if (!predicate) {
    (glw.array as Float32Array).fill(amount);
  } else {
    eachTriangle(geo, (i, centre, normal) => {
      if (predicate(centre, normal, i / 3)) for (let k = 0; k < 3; k++) glw.setX(i + k, amount);
    });
  }
  glw.needsUpdate = true;
  return geo;
}

/** Multiply every colour by `factor` (≥ 0). Quick value variation per part. */
export function shade(geo: BufferGeometry, factor: number): BufferGeometry {
  const col = geo.getAttribute('color');
  const arr = col.array as Float32Array;
  for (let i = 0; i < arr.length; i++) arr[i] = arr[i]! * factor;
  col.needsUpdate = true;
  return geo;
}

const MERGED_ATTRIBUTES: ReadonlyArray<[string, number]> = [
  ['position', 3],
  ['normal', 3],
  ['color', 3],
  ['glow', 1],
];

/** Concatenate toolkit geometries into a new one. Inputs are not changed. */
export function merge(geos: BufferGeometry[]): BufferGeometry {
  let total = 0;
  for (const g of geos) total += g.getAttribute('position').count;
  const out = new BufferGeometry();
  for (const [name, size] of MERGED_ATTRIBUTES) {
    const arr = new Float32Array(total * size);
    let offset = 0;
    for (const g of geos) {
      const attr = g.getAttribute(name);
      const count = g.getAttribute('position').count;
      if (attr) arr.set(attr.array as Float32Array, offset);
      offset += count * size;
    }
    out.setAttribute(name, new Float32BufferAttribute(arr, size));
  }
  return out;
}

/** Place a piece at (x, y, z), optionally rotated (Euler XYZ). */
export function at(g: BufferGeometry, x: number, y: number, z: number, rot?: Vec3): BufferGeometry {
  return place(g, { pos: [x, y, z], ...(rot ? { rot } : {}) });
}

/** 12-triangle box (no bevel) for small details. */
export function box(w: number, h: number, d: number, color: number): BufferGeometry {
  return chamferBox(w, h, d, 0, color);
}
