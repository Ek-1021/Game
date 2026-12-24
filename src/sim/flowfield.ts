import type { Walkability } from './world-map';

const UNREACHED = 0x7fffffff;
// 8-neighbourhood: dx, dz, cost (×10 for integer math).
const NEIGHBOURS: readonly [number, number, number][] = [
  [1, 0, 10],
  [-1, 0, 10],
  [0, 1, 10],
  [0, -1, 10],
  [1, 1, 14],
  [1, -1, 14],
  [-1, 1, 14],
  [-1, -1, 14],
];

/**
 * Distance field around a target over a square window of cells. Enemies read
 * the downhill neighbour to walk around buildings toward the player.
 */
export class FlowField {
  private readonly size: number;
  private readonly dist: Int32Array;
  private readonly walk: Uint8Array;
  private readonly queue: Int32Array;
  private originX = 0;
  private originZ = 0;
  private targetX = 0;
  private targetZ = 0;
  private ready = false;

  constructor(readonly radiusCells = 40) {
    this.size = radiusCells * 2 + 1;
    this.dist = new Int32Array(this.size * this.size);
    this.walk = new Uint8Array(this.size * this.size);
    this.queue = new Int32Array(this.size * this.size);
  }

  /** Where the field leads to. */
  get target(): { x: number; z: number } {
    return { x: this.targetX, z: this.targetZ };
  }

  /** Rebuilds the field toward (px, pz). */
  update(px: number, pz: number, map: Walkability): void {
    const n = this.size;
    this.targetX = px;
    this.targetZ = pz;
    this.originX = Math.floor(px) - this.radiusCells;
    this.originZ = Math.floor(pz) - this.radiusCells;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        this.walk[i] = map.isWalkable(this.originX + x + 0.5, this.originZ + z + 0.5) ? 1 : 0;
        this.dist[i] = UNREACHED;
      }
    }
    const start = this.radiusCells * n + this.radiusCells;
    // Dijkstra-lite: a bucketed BFS is enough because costs are 10/14 and the
    // window is small; we relax with a FIFO and re-queue on improvement.
    let head = 0;
    let tail = 0;
    this.dist[start] = 0;
    this.walk[start] = 1;
    this.queue[tail++] = start;
    const cap = this.queue.length;
    let count = 1;
    while (count > 0) {
      const i = this.queue[head] as number;
      head = (head + 1) % cap;
      count--;
      const cx = i % n;
      const cz = (i - cx) / n;
      const d = this.dist[i] as number;
      for (const [dx, dz, cost] of NEIGHBOURS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const j = nz * n + nx;
        if (!this.walk[j]) continue;
        if (dx !== 0 && dz !== 0) {
          if (!this.walk[cz * n + nx] || !this.walk[nz * n + cx]) continue;
        }
        const nd = d + cost;
        if (nd < (this.dist[j] as number)) {
          this.dist[j] = nd;
          if (count < cap) {
            this.queue[tail] = j;
            tail = (tail + 1) % cap;
            count++;
          }
        }
      }
    }
    this.ready = true;
  }

  /**
   * Whether (x, z) can walk to the target. Cells outside the window are
   * unknown and reported as reachable so the caller does not over-reject.
   */
  reachable(x: number, z: number): boolean {
    if (!this.ready) return true;
    const n = this.size;
    const cx = Math.floor(x) - this.originX;
    const cz = Math.floor(z) - this.originZ;
    if (cx < 0 || cz < 0 || cx >= n || cz >= n) return true;
    return this.dist[cz * n + cx] !== UNREACHED;
  }

  /**
   * Like direction(), but from a cell an obstacle covers (a body pressed
   * against it) it points at the open neighbour nearest the target.
   */
  directionNear(x: number, z: number, out: { x: number; z: number }): boolean {
    if (this.direction(x, z, out)) return true;
    if (!this.ready) return false;
    const n = this.size;
    const cx = Math.floor(x) - this.originX;
    const cz = Math.floor(z) - this.originZ;
    let best = UNREACHED;
    let tx = 0;
    let tz = 0;
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const d = this.dist[nz * n + nx] as number;
      if (d < best) {
        best = d;
        tx = this.originX + nx + 0.5;
        tz = this.originZ + nz + 0.5;
      }
    }
    if (best === UNREACHED) return false;
    const l = Math.hypot(tx - x, tz - z) || 1;
    out.x = (tx - x) / l;
    out.z = (tz - z) / l;
    return true;
  }

  /**
   * Unit direction to walk from (x, z). False when outside the window or
   * unreachable — callers then fall back to steering straight at the target.
   */
  direction(x: number, z: number, out: { x: number; z: number }): boolean {
    if (!this.ready) return false;
    const n = this.size;
    const cx = Math.floor(x) - this.originX;
    const cz = Math.floor(z) - this.originZ;
    if (cx < 0 || cz < 0 || cx >= n || cz >= n) return false;
    const i = cz * n + cx;
    const d = this.dist[i] as number;
    if (d === UNREACHED) return false;
    if (d === 0) {
      const dx = this.targetX - x;
      const dz = this.targetZ - z;
      const l = Math.hypot(dx, dz) || 1;
      out.x = dx / l;
      out.z = dz / l;
      return true;
    }
    let best = d;
    let bx = 0;
    let bz = 0;
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      if (dx !== 0 && dz !== 0) {
        if (!this.walk[cz * n + nx] || !this.walk[nz * n + cx]) continue;
      }
      const nd = this.dist[nz * n + nx] as number;
      if (nd < best) {
        best = nd;
        bx = dx;
        bz = dz;
      }
    }
    if (bx === 0 && bz === 0) return false;
    // Aim at the centre of the downhill cell for smooth paths.
    const tx = this.originX + cx + bx + 0.5 - x;
    const tz = this.originZ + cz + bz + 0.5 - z;
    const l = Math.hypot(tx, tz) || 1;
    out.x = tx / l;
    out.z = tz / l;
    return true;
  }
}
