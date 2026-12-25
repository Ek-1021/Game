import { AT_GROUND, blockAlong, distanceTo, level, pushOut, type Collider, type Flight } from './colliders';
import { CHUNK_SIZE, Cell, generateChunk, localIndex, type ChunkLayout } from './city-layout';
import { chunkInWorld, sealChunk } from './world-bounds';

export type ChunkGenerator = (cx: number, cz: number, seed: number, places?: boolean) => ChunkLayout;

export interface Walkability {
  isWalkable(x: number, z: number): boolean;
  /** Nothing solid lies straight between the two points. */
  lineOfSight?(ax: number, az: number, bx: number, bz: number): boolean;
}

/**
 * Collision map over lazily generated chunks. Chunks are pure functions of
 * (cx, cz, seed), so pruned chunks regenerate identically. Chunks beyond the
 * playable square are sealed (world-bounds.ts): the invisible walls.
 */
export class WorldMap implements Walkability {
  private readonly chunks = new Map<number, ChunkLayout>();
  /** Query counter: each query marks the colliders it has tested with it. */
  private stamp = 0;

  /** `generate` builds a chunk from (cx, cz, seed); tests pass hand-made chunks. `places`: see generateChunk. */
  constructor(
    readonly seed: number,
    private readonly generate: ChunkGenerator = generateChunk,
    readonly places = true,
  ) {}

  private static key(cx: number, cz: number): number {
    // Packs two signed 16-bit coordinates into one number key.
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  chunk(cx: number, cz: number): ChunkLayout {
    const k = WorldMap.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = this.generate(cx, cz, this.seed, this.places);
      // Beyond the invisible walls the city is solid (W3).
      if (!chunkInWorld(cx, cz)) c = sealChunk(c);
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
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const c = this.chunk(cx, cz);
    return c.blocked[localIndex(Math.floor(x - cx * CHUNK_SIZE), Math.floor(z - cz * CHUNK_SIZE))] === 0;
  }

  /**
   * True if nothing blocks a walker, a bullet or spit flying at `height` m
   * straight from a to b (0 = at the ground: any collider blocks).
   */
  lineOfSight(ax: number, az: number, bx: number, bz: number, height = 0): boolean {
    return this.shotBlockedAt(ax, az, bx, bz, height === 0 ? AT_GROUND : level(height)) === Infinity;
  }

  /**
   * Fraction 0..1 of the segment a→b at which a projectile with this flight
   * first hits a collider standing taller than it, or Infinity if none does.
   * Walks the cells along the segment (Amanatides–Woo) and tests the
   * colliders listed in each.
   */
  shotBlockedAt(ax: number, az: number, bx: number, bz: number, flight: Flight): number {
    const stamp = ++this.stamp;
    let best = Infinity;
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
      if (tEnter > best) return best;
      const cx = Math.floor(ix / CHUNK_SIZE);
      const cz = Math.floor(iz / CHUNK_SIZE);
      const ch = this.chunk(cx, cz);
      const li = localIndex(ix - cx * CHUNK_SIZE, iz - cz * CHUNK_SIZE);
      for (let k = ch.cellStart[li] as number, end = ch.cellStart[li + 1] as number; k < end; k++) {
        const col = ch.colliders[ch.cellItems[k] as number] as Collider;
        if (col.stamp === stamp) continue;
        col.stamp = stamp;
        const t = blockAlong(col, ax, az, bx, bz, flight);
        if (t < best) best = t;
      }
      if (ix === ex && iz === ez) return best;
      if (tMaxX < tMaxZ) {
        if (tMaxX > 1) return best;
        tEnter = tMaxX;
        tMaxX += tDeltaX;
        ix += stepX;
      } else {
        if (tMaxZ > 1) return best;
        tEnter = tMaxZ;
        tMaxZ += tDeltaZ;
        iz += stepZ;
      }
    }
    return best;
  }

  /**
   * Pushes a circle out of every collider it overlaps. Mutates p.
   * Returns true if the circle was moved.
   */
  resolveCircle(p: { x: number; z: number }, r: number): boolean {
    let moved = false;
    for (let iter = 0; iter < 3; iter++) {
      const stamp = ++this.stamp;
      let any = false;
      const x0 = Math.floor(p.x - r);
      const x1 = Math.floor(p.x + r);
      const z0 = Math.floor(p.z - r);
      const z1 = Math.floor(p.z + r);
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const cx = Math.floor(gx / CHUNK_SIZE);
          const cz = Math.floor(gz / CHUNK_SIZE);
          const ch = this.chunk(cx, cz);
          const li = localIndex(gx - cx * CHUNK_SIZE, gz - cz * CHUNK_SIZE);
          for (let k = ch.cellStart[li] as number, end = ch.cellStart[li + 1] as number; k < end; k++) {
            const col = ch.colliders[ch.cellItems[k] as number] as Collider;
            if (col.stamp === stamp) continue;
            col.stamp = stamp;
            if (pushOut(col, p, r)) any = true;
          }
        }
      }
      if (!any) break;
      moved = true;
    }
    return moved;
  }

  /** True if a circle of radius r at (x, z) overlaps any collider. */
  blockedAt(x: number, z: number, r = 0): boolean {
    const stamp = ++this.stamp;
    for (let gz = Math.floor(z - r); gz <= Math.floor(z + r); gz++) {
      for (let gx = Math.floor(x - r); gx <= Math.floor(x + r); gx++) {
        const cx = Math.floor(gx / CHUNK_SIZE);
        const cz = Math.floor(gz / CHUNK_SIZE);
        const ch = this.chunk(cx, cz);
        const li = localIndex(gx - cx * CHUNK_SIZE, gz - cz * CHUNK_SIZE);
        for (let k = ch.cellStart[li] as number, end = ch.cellStart[li + 1] as number; k < end; k++) {
          const col = ch.colliders[ch.cellItems[k] as number] as Collider;
          if (col.stamp === stamp) continue;
          col.stamp = stamp;
          if (distanceTo(col, x, z) < r) return true;
        }
      }
    }
    return false;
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
