/**
 * Baked per-vertex ambient occlusion. Flat-shaded low poly reads as plastic
 * without it; with it, armpits, the gap under a car, the base of a wall and
 * the corners of a window recess get the soft darkening that makes a model
 * feel solid. It is baked once at build time into the vertex colours, so it
 * costs nothing per frame.
 */
import { type BufferGeometry, Vector3 } from 'three';

export interface AOOptions {
  /** Rays per vertex (cosine-weighted hemisphere). */
  samples?: number;
  /** Occluders farther than this do not darken. Model units (metres). */
  distance?: number;
  /** 0 = no effect, 1 = fully occluded vertices go black. */
  strength?: number;
  /** A ground plane at this height also occludes (feet, car bellies). */
  groundY?: number | null;
  /** Extra geometry (same space) that casts occlusion but is not shaded. */
  occluders?: BufferGeometry[];
  /** Ray start offset along the normal, avoids self-hits. */
  bias?: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Deterministic cosine-weighted directions around +Y. */
function hemisphere(samples: number): Vector3[] {
  const dirs: Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    const u = (i + 0.5) / samples;
    const r = Math.sqrt(u);
    const phi = i * GOLDEN_ANGLE;
    dirs.push(new Vector3(r * Math.cos(phi), Math.sqrt(1 - u), r * Math.sin(phi)));
  }
  return dirs;
}

/** Three numbers per vertex (positions are never indexed in the toolkit). */
function writePositions(geos: BufferGeometry[]): Float32Array {
  let total = 0;
  for (const g of geos) total += g.getAttribute('position').count;
  const arr = new Float32Array(total * 3);
  let offset = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    arr.set(p.array as Float32Array, offset);
    offset += p.count * 3;
  }
  return arr;
}

/** Most cells along one axis of the grid (a long thin model would otherwise need a huge one). */
const MAX_CELLS = 64;
/** Cells along the reach: smaller cells fit the reach closer, but a triangle is then listed in more of them. */
const CELLS_PER_REACH = 2;

/**
 * The occluding triangles sorted into a uniform grid, so that a vertex looks
 * only at those within its reach. AO rays are short next to the model, and
 * every ray of a vertex starts at the same place: finding the few triangles
 * near the vertex once and testing its rays against those costs a fraction
 * of walking a tree through the whole model for each ray.
 */
class TriangleGrid {
  private readonly min: [number, number, number] = [Infinity, Infinity, Infinity];
  private readonly n: [number, number, number] = [1, 1, 1];
  private readonly inv: [number, number, number] = [0, 0, 0];
  /** Triangles of cell c: items[start[c]] .. items[start[c + 1] - 1]. */
  private readonly start: Uint32Array;
  private readonly items: Uint32Array;
  /** The last query that saw each triangle (one spans several cells). */
  private readonly seen: Uint32Array;
  private query = 0;
  /** The triangles the last `near` call found, `count` of them. */
  readonly found: Uint32Array;
  count = 0;

  constructor(
    tri: Float32Array,
    reach: number,
  ) {
    const tris = tri.length / 9;
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tri.length; i++) {
      const a = i % 3;
      const v = tri[i]!;
      if (v < this.min[a]!) this.min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    for (let a = 0; a < 3; a++) {
      const size = Math.max(0, max[a]! - this.min[a]!);
      const n = Math.max(1, Math.min(MAX_CELLS, Math.ceil((size / reach) * CELLS_PER_REACH)));
      this.n[a] = n;
      this.inv[a] = size > 0 ? n / size : 0;
    }
    this.start = new Uint32Array(this.n[0] * this.n[1] * this.n[2] + 1);
    this.seen = new Uint32Array(tris);
    this.found = new Uint32Array(tris);
    // Count, then fill (each cell's list in triangle order).
    const lo = [0, 0, 0];
    const hi = [0, 0, 0];
    const eachCell = (t: number, fn: (cell: number) => void): void => {
      for (let a = 0; a < 3; a++) {
        const p = tri[t * 9 + a]!;
        const q = tri[t * 9 + 3 + a]!;
        const r = tri[t * 9 + 6 + a]!;
        lo[a] = this.cell(a, Math.min(p, q, r));
        hi[a] = this.cell(a, Math.max(p, q, r));
      }
      for (let z = lo[2]!; z <= hi[2]!; z++)
        for (let y = lo[1]!; y <= hi[1]!; y++)
          for (let x = lo[0]!; x <= hi[0]!; x++) fn(x + this.n[0] * (y + this.n[1] * z));
    };
    const start = this.start;
    for (let t = 0; t < tris; t++) eachCell(t, (c) => start[c + 1]!++);
    for (let c = 1; c < start.length; c++) start[c]! += start[c - 1]!;
    this.items = new Uint32Array(start[start.length - 1]!);
    const next = start.slice();
    for (let t = 0; t < tris; t++) eachCell(t, (c) => (this.items[next[c]!++] = t));
  }

  private cell(axis: number, v: number): number {
    const i = Math.floor((v - this.min[axis]!) * this.inv[axis]!);
    return i < 0 ? 0 : i >= this.n[axis]! ? this.n[axis]! - 1 : i;
  }

  /** Lists in `found` every triangle in the cells within `reach` of the point. */
  near(x: number, y: number, z: number, reach: number): void {
    const stamp = ++this.query;
    const { start, items, seen, found, n } = this;
    const x0 = this.cell(0, x - reach);
    const x1 = this.cell(0, x + reach);
    const y0 = this.cell(1, y - reach);
    const y1 = this.cell(1, y + reach);
    const z0 = this.cell(2, z - reach);
    const z1 = this.cell(2, z + reach);
    let count = 0;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cy = y0; cy <= y1; cy++) {
        const row = n[0] * (cy + n[1] * cz);
        const end = start[row + x1 + 1]!;
        for (let k = start[row + x0]!; k < end; k++) {
          const t = items[k]!;
          if (seen[t] === stamp) continue;
          seen[t] = stamp;
          found[count++] = t;
        }
      }
    }
    this.count = count;
  }
}

/**
 * The factor worked out for each place and direction: faces that meet share
 * corners, so most vertices of a model repeat one already done. Keys are six
 * whole numbers (position to 0.1 mm, normal to 0.01) in an open hash table;
 * text keys cost about as much as the rays.
 */
class FactorTable {
  private readonly mask: number;
  private readonly keys: Int32Array;
  private readonly factors: Float64Array;

  constructor(vertices: number) {
    let size = 16;
    while (size < vertices * 2) size *= 2;
    this.mask = size - 1;
    this.keys = new Int32Array(size * 6);
    // Not a number: an empty slot.
    this.factors = new Float64Array(size).fill(NaN);
  }

  /** The slot of this vertex: its own if it was seen before, else the empty one to `set`. */
  slot(p: Vector3, n: Vector3): number {
    const a = Math.round(p.x * 1e4);
    const b = Math.round(p.y * 1e4);
    const c = Math.round(p.z * 1e4);
    const d = Math.round(n.x * 100);
    const e = Math.round(n.y * 100);
    const f = Math.round(n.z * 100);
    let h = Math.imul(a, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15) ^ b, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13) ^ c, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 16) ^ (d + e * 256 + f * 65536), 0x27d4eb2f);
    let i = (h ^ (h >>> 15)) & this.mask;
    const { keys, factors } = this;
    for (; ; i = (i + 1) & this.mask) {
      const k = i * 6;
      if (Number.isNaN(factors[i]!)) {
        keys[k] = a;
        keys[k + 1] = b;
        keys[k + 2] = c;
        keys[k + 3] = d;
        keys[k + 4] = e;
        keys[k + 5] = f;
        return i;
      }
      if (keys[k] === a && keys[k + 1] === b && keys[k + 2] === c && keys[k + 3] === d && keys[k + 4] === e && keys[k + 5] === f) return i;
    }
  }

  /** The factor kept in a slot; NaN when it is still empty. */
  get(slot: number): number {
    return this.factors[slot]!;
  }

  set(slot: number, factor: number): void {
    this.factors[slot] = factor;
  }
}

/**
 * Numbers kept per candidate triangle: its plane (normal, and the offset that
 * gives a ray's distance to it), a corner and the two edges from it.
 */
const CAND = 13;

/**
 * Darken `geo`'s vertex colours in place by how enclosed each vertex is.
 * Vertices with glow > 0 are left alone (lights do not sit in shadow).
 * Calling it twice compounds the effect — bake once per model.
 */
export function bakeAO(geo: BufferGeometry, opts: AOOptions = {}): void {
  const samples = opts.samples ?? 24;
  const distance = opts.distance ?? 0.5;
  const strength = opts.strength ?? 0.85;
  const groundY = opts.groundY ?? null;
  const bias = opts.bias ?? 0.002;

  const tri = writePositions([geo, ...(opts.occluders ?? [])]);
  // A ray ends at most this far from its vertex: its length, and its start's offset.
  const reach = distance + bias * 4;
  const far = distance + bias;
  const grid = new TriangleGrid(tri, reach);
  const dirs = hemisphere(samples);

  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const glw = geo.getAttribute('glow');

  const done = new FactorTable(pos.count);
  const p = new Vector3();
  const n = new Vector3();
  const t = new Vector3();
  const bt = new Vector3();
  const helper = new Vector3();
  let cand = new Float64Array(CAND * 64);

  for (let i = 0; i < pos.count; i++) {
    if (glw && glw.getX(i) > 0) continue;
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    const slot = done.slot(p, n);
    let factor = done.get(slot);
    if (Number.isNaN(factor)) {
      // tangent frame around the normal
      helper.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0);
      t.crossVectors(helper, n).normalize();
      bt.crossVectors(n, t);

      // The triangles this vertex's rays could meet, in its own frame (x along t, y along n, z along bt).
      grid.near(p.x, p.y, p.z, reach);
      if (cand.length < grid.count * CAND) cand = new Float64Array(grid.count * CAND * 2);
      let m = 0;
      for (let k = 0; k < grid.count; k++) {
        const o = grid.found[k]! * 9;
        const ax = tri[o]! - p.x;
        const ay = tri[o + 1]! - p.y;
        const az = tri[o + 2]! - p.z;
        const bx = tri[o + 3]! - p.x;
        const by = tri[o + 4]! - p.y;
        const bz = tri[o + 5]! - p.z;
        const cx = tri[o + 6]! - p.x;
        const cy = tri[o + 7]! - p.y;
        const cz = tri[o + 8]! - p.z;
        // Every ray starts at least one bias above the vertex's plane and climbs: what lies wholly
        // under that is never met (the vertex's own face, and all of a convex body).
        const a1 = ax * n.x + ay * n.y + az * n.z;
        const b1 = bx * n.x + by * n.y + bz * n.z;
        const c1 = cx * n.x + cy * n.y + cz * n.z;
        if ((a1 < bias * 0.99 && b1 < bias * 0.99 && c1 < bias * 0.99) || (a1 > reach && b1 > reach && c1 > reach)) continue;
        const a0 = ax * t.x + ay * t.y + az * t.z;
        const b0 = bx * t.x + by * t.y + bz * t.z;
        const c0 = cx * t.x + cy * t.y + cz * t.z;
        if ((a0 > reach && b0 > reach && c0 > reach) || (a0 < -reach && b0 < -reach && c0 < -reach)) continue;
        const a2 = ax * bt.x + ay * bt.y + az * bt.z;
        const b2 = bx * bt.x + by * bt.y + bz * bt.z;
        const c2 = cx * bt.x + cy * bt.y + cz * bt.z;
        if ((a2 > reach && b2 > reach && c2 > reach) || (a2 < -reach && b2 < -reach && c2 < -reach)) continue;
        // Its bounds against the ball of the reach (the corners of the box above lie outside it).
        const near0 = Math.max(0, Math.min(a0, b0, c0), -Math.max(a0, b0, c0));
        const near1 = Math.max(0, Math.min(a1, b1, c1), -Math.max(a1, b1, c1));
        const near2 = Math.max(0, Math.min(a2, b2, c2), -Math.max(a2, b2, c2));
        if (near0 * near0 + near1 * near1 + near2 * near2 > reach * reach) continue;
        const e1x = b0 - a0;
        const e1y = b1 - a1;
        const e1z = b2 - a2;
        const e2x = c0 - a0;
        const e2y = c1 - a1;
        const e2z = c2 - a2;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const offset = a0 * nx + (a1 - 2 * bias) * ny + a2 * nz;
        // The plane itself out of reach (or a sliver with no plane).
        const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (size === 0 || Math.abs(offset) > distance * size) continue;
        // Kept facing away from the vertex (the two edges swapped if need be), so a ray meets it only on its way out.
        const back = offset < 0;
        cand[m] = back ? -nx : nx;
        cand[m + 1] = back ? -ny : ny;
        cand[m + 2] = back ? -nz : nz;
        cand[m + 3] = back ? -offset : offset;
        cand[m + 4] = a0;
        cand[m + 5] = a1;
        cand[m + 6] = a2;
        cand[m + 7] = back ? e2x : e1x;
        cand[m + 8] = back ? e2y : e1y;
        cand[m + 9] = back ? e2z : e1z;
        cand[m + 10] = back ? e1x : e2x;
        cand[m + 11] = back ? e1y : e2y;
        cand[m + 12] = back ? e1z : e2z;
        m += CAND;
      }

      let occlusion = 0;
      for (const d of dirs) {
        const dx = d.x;
        const dy = d.y;
        const dz = d.z;
        // Start 2·bias off the surface and one bias step back along the ray:
        // the vertex's own (convex) face stays behind the ray, while a surface
        // that merely touches the vertex (a wall on a floor) is still hit.
        const ox = -bias * dx;
        const oy = 2 * bias - bias * dy;
        const oz = -bias * dz;
        let nearest = far;
        let blocked = false;
        for (let k = 0; k < m; k += CAND) {
          // The plane is met at offset / across + bias along the ray. Most triangles are farther than the
          // nearest hit so far, or behind (but for one within a bias of the vertex): no division needed for those.
          const across = dx * cand[k]! + dy * cand[k + 1]! + dz * cand[k + 2]!;
          const offset = cand[k + 3]!;
          if (across > 0 ? offset > (nearest - bias) * across : across === 0 || offset > -bias * across) continue;
          // Inside the triangle? (Möller–Trumbore, both sides.)
          const sx = ox - cand[k + 4]!;
          const sy = oy - cand[k + 5]!;
          const sz = oz - cand[k + 6]!;
          const qx = sy * dz - sz * dy;
          const qy = sz * dx - sx * dz;
          const qz = sx * dy - sy * dx;
          const u = -(cand[k + 10]! * qx + cand[k + 11]! * qy + cand[k + 12]! * qz) / across;
          if (u < 0 || u > 1) continue;
          const v = (cand[k + 7]! * qx + cand[k + 8]! * qy + cand[k + 9]! * qz) / across;
          if (v < 0 || u + v > 1) continue;
          nearest = offset / across + bias;
          blocked = true;
        }
        let hitT = blocked ? Math.max(0, nearest - bias) : Infinity;
        if (groundY !== null) {
          const down = dx * t.y + dy * n.y + dz * bt.y;
          if (down < -1e-6) {
            // origin under the plane (float drift on a vertex at groundY) → blocked at once
            const oyWorld = p.y + ox * t.y + oy * n.y + oz * bt.y;
            const g = Math.max(0, (groundY - oyWorld) / down - bias);
            if (g < hitT) hitT = g;
          }
        }
        if (hitT < distance) occlusion += 1 - hitT / distance;
      }
      const ao = 1 - occlusion / samples;
      factor = 1 - strength * (1 - ao);
      done.set(slot, factor);
    }
    col.setXYZ(i, col.getX(i) * factor, col.getY(i) * factor, col.getZ(i) * factor);
  }
  col.needsUpdate = true;
}
