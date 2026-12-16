import { CHUNK_SIZE, Cell, generateChunk, localIndex, type ChunkLayout } from './city-layout';

export interface Walkability {
  isWalkable(x: number, z: number): boolean;
}

/**
 * Infinite collision map over lazily generated chunks. Chunks are pure
 * functions of (cx, cz, seed), so pruned chunks regenerate identically.
 */
export class WorldMap implements Walkability {
  private readonly chunks = new Map<number, ChunkLayout>();

  constructor(readonly seed: number) {}

  private static key(cx: number, cz: number): number {
    // Packs two signed 16-bit coordinates into one number key.
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  chunk(cx: number, cz: number): ChunkLayout {
    const k = WorldMap.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = generateChunk(cx, cz, this.seed);
      this.chunks.set(k, c);
    }
    return c;
  }

  loadedChunkCount(): number {
    return this.chunks.size;
  }

  cell(x: number, z: number): Cell {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const lx = Math.floor(x - cx * CHUNK_SIZE);
    const lz = Math.floor(z - cz * CHUNK_SIZE);
    return this.chunk(cx, cz).cells[localIndex(lx, lz)] as Cell;
  }

  isWalkable(x: number, z: number): boolean {
    return this.cell(x, z) === Cell.Walk;
  }

  blocksShot(x: number, z: number): boolean {
    return this.cell(x, z) === Cell.Tall;
  }

  /** True if no Tall cell lies between a and b. */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    return this.shotBlockedAt(ax, az, bx, bz) === Infinity;
  }

  /**
   * Grid traversal (Amanatides–Woo) from a to b. Returns the fraction 0..1 of
   * the segment at which it first enters a Tall cell, or Infinity if none.
   */
  shotBlockedAt(ax: number, az: number, bx: number, bz: number): number {
    let ix = Math.floor(ax);
    let iz = Math.floor(az);
    const ex = Math.floor(bx);
    const ez = Math.floor(bz);
    const dx = bx - ax;
    const dz = bz - az;
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? ix + 1 - ax : ax - ix) * tDeltaX : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? iz + 1 - az : az - iz) * tDeltaZ : Infinity;
    let tEnter = 0;
    for (let guard = 0; guard < 1024; guard++) {
      if (this.cell(ix + 0.5, iz + 0.5) === Cell.Tall) return tEnter;
      if (ix === ex && iz === ez) return Infinity;
      if (tMaxX < tMaxZ) {
        if (tMaxX > 1) return Infinity;
        tEnter = tMaxX;
        tMaxX += tDeltaX;
        ix += stepX;
      } else {
        if (tMaxZ > 1) return Infinity;
        tEnter = tMaxZ;
        tMaxZ += tDeltaZ;
        iz += stepZ;
      }
    }
    return Infinity;
  }

  /**
   * Pushes a circle out of any blocked cell it overlaps. Mutates p.
   * Returns true if the circle was moved.
   */
  resolveCircle(p: { x: number; z: number }, r: number): boolean {
    let moved = false;
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      const x0 = Math.floor(p.x - r);
      const x1 = Math.floor(p.x + r);
      const z0 = Math.floor(p.z - r);
      const z1 = Math.floor(p.z + r);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (this.cell(cx + 0.5, cz + 0.5) === Cell.Walk) continue;
          const nx = Math.max(cx, Math.min(p.x, cx + 1));
          const nz = Math.max(cz, Math.min(p.z, cz + 1));
          let ddx = p.x - nx;
          let ddz = p.z - nz;
          let d2 = ddx * ddx + ddz * ddz;
          if (d2 >= r * r) continue;
          if (d2 < 1e-12) {
            // Centre inside the cell: leave through the nearest face.
            const left = p.x - cx;
            const right = cx + 1 - p.x;
            const top = p.z - cz;
            const bottom = cz + 1 - p.z;
            const m = Math.min(left, right, top, bottom);
            if (m === left) p.x = cx - r;
            else if (m === right) p.x = cx + 1 + r;
            else if (m === top) p.z = cz - r;
            else p.z = cz + 1 + r;
          } else {
            const d = Math.sqrt(d2);
            const push = r - d;
            ddx /= d;
            ddz /= d;
            p.x += ddx * push;
            p.z += ddz * push;
            d2 = 0;
          }
          any = true;
        }
      }
      if (!any) break;
      moved = true;
    }
    return moved;
  }

  /** Centre of the nearest walkable cell whose 4 neighbours are also walkable. */
  findWalkableNear(x: number, z: number, maxR: number): { x: number; z: number } | null {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const open = (cx: number, cz: number) =>
      this.isWalkable(cx + 0.5, cz + 0.5) &&
      this.isWalkable(cx + 1.5, cz + 0.5) &&
      this.isWalkable(cx - 0.5, cz + 0.5) &&
      this.isWalkable(cx + 0.5, cz + 1.5) &&
      this.isWalkable(cx + 0.5, cz - 0.5);
    if (open(bx, bz)) return { x: bx + 0.5, z: bz + 0.5 };
    for (let ring = 1; ring <= maxR; ring++) {
      for (let i = -ring; i <= ring; i++) {
        const candidates: [number, number][] = [
          [bx + i, bz - ring],
          [bx + i, bz + ring],
          [bx - ring, bz + i],
          [bx + ring, bz + i],
        ];
        for (const [cx, cz] of candidates) if (open(cx, cz)) return { x: cx + 0.5, z: cz + 0.5 };
      }
    }
    return null;
  }

  /** Forgets chunks more than `keep` chunks away (Chebyshev) from (x, z). */
  prune(x: number, z: number, keep: number): void {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > keep) this.chunks.delete(k);
    }
  }
}
