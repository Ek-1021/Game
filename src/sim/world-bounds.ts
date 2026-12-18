/**
 * The edge of the playable city (W3): invisible walls around a square of
 * chunks centred on the start plaza (MAP.chunkRadius). A chunk outside the
 * square keeps its streets and buildings for the renderer, but for the
 * simulation it is solid: every cell is blocked (no path, no spawn, no
 * crate, no orb resting there) and one collider fills it, so the survivor,
 * zombies and orbs are pushed back at the line. The collider's top is 0, so
 * nothing that flies (rounds, spit) is stopped by it: the walls are felt,
 * not seen.
 */
import { MAP } from '../config/balance';
import { CHUNK_SIZE, type ChunkLayout } from './city-layout';
import { box } from './colliders';

/** The playable square in world metres: [min, max) on both axes. */
export const WORLD_MIN = -MAP.chunkRadius * CHUNK_SIZE;
export const WORLD_MAX = (MAP.chunkRadius + 1) * CHUNK_SIZE;

/** True for a chunk inside the playable square. */
export function chunkInWorld(cx: number, cz: number): boolean {
  return Math.abs(cx) <= MAP.chunkRadius && Math.abs(cz) <= MAP.chunkRadius;
}

/** True for a point inside the playable square. */
export function inWorld(x: number, z: number): boolean {
  return x >= WORLD_MIN && x < WORLD_MAX && z >= WORLD_MIN && z < WORLD_MAX;
}

/**
 * The same chunk made solid for the simulation: all cells blocked and one
 * collider over the whole chunk, listed in every cell. Props, buildings,
 * lights and cell kinds are left as they are (the renderer still draws them).
 */
export function sealChunk(c: ChunkLayout): ChunkLayout {
  const n = CHUNK_SIZE * CHUNK_SIZE;
  const half = CHUNK_SIZE / 2;
  const fill = box(c.cx * CHUNK_SIZE + half, c.cz * CHUNK_SIZE + half, half, half, 0, 0);
  const colliders = [...c.colliders, fill];
  const fillIndex = colliders.length - 1;
  const cellStart = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) cellStart[i + 1] = (cellStart[i] as number) + ((c.cellStart[i + 1] as number) - (c.cellStart[i] as number)) + 1;
  const cellItems = new Uint16Array(cellStart[n] as number);
  for (let i = 0; i < n; i++) {
    const from = c.cellStart[i] as number;
    const to = c.cellStart[i + 1] as number;
    const at = cellStart[i] as number;
    cellItems.set(c.cellItems.subarray(from, to), at);
    cellItems[at + (to - from)] = fillIndex;
  }
  return { ...c, colliders, blocked: new Uint8Array(n).fill(1), cellStart, cellItems };
}

