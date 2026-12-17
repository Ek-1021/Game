/**
 * A test city: one chunk holding only the props and buildings a test asks
 * for, the rest empty plaza. Shared by the collision and orb tests.
 */
import { assembleChunk, CHUNK_SIZE, type BuildingSpec, type PropPlacement, type PropType } from '../../src/sim/city-layout';
import { WorldMap, type ChunkGenerator } from '../../src/sim/world-map';

/** Off the cell grid on purpose. */
export const AT = { x: 20.37, z: 19.61 } as const;

export function sizeOf(type: PropType): number {
  return type === 'wallRuin' ? 7 : type === 'rubblePile' ? 2.4 : 1;
}

export function chunksWith(props: PropPlacement[], buildings: BuildingSpec[] = []): ChunkGenerator {
  return (cx, cz) =>
    assembleChunk(
      cx,
      cz,
      'plaza',
      new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
      cx === 0 && cz === 0 ? props.map((p) => ({ ...p })) : [],
      cx === 0 && cz === 0 ? buildings : [],
      [],
    );
}

export function mapWith(props: PropPlacement[], buildings: BuildingSpec[] = []): WorldMap {
  return new WorldMap(1, chunksWith(props, buildings));
}

export function place(type: PropType, rotDeg: number, variant = 0): PropPlacement {
  return { type, x: AT.x, z: AT.z, rot: (rotDeg * Math.PI) / 180, variant, scale: sizeOf(type) };
}

export const BUILDING: BuildingSpec = { x: AT.x, z: AT.z, w: 8.5, d: 6, floors: 3, style: 'apartment', ruin: 0.3, front: 2, seed: 7 };
