/**
 * Where a run begins: another part of the city every time, worked out from the
 * run's seed (Eren: "hep aynı yerde doğmasın"). Any open spot on any block
 * will do, street, park or car park alike, as long as
 *
 * - the block is not on the city's edge, so there is somewhere to run in every direction,
 * - the army's camp is a walk away (START.fromCamp): its crates are not a gift,
 * - nothing stands within START.room, and the streets round the block can be reached on foot.
 */
import { MAP, START } from '../config/balance';
import { Rng } from '../core/rng';
import { CHUNK_SIZE, PLAYER_START } from './city-layout';
import type { FlowField } from './flowfield';
import { placesOf, type Camp } from './special-places';
import type { WorldMap } from './world-map';

/** Spots tried on a block before the next block is. */
const TRIES = 12;

/** Blocks between this one and the camp's nearest, 1 for a neighbour. */
export function blocksFromCamp({ cx, cz }: Camp, x: number, z: number): number {
  const away = (c: number, at: number) => (c < at ? at - c : c > at + 1 ? c - at - 1 : 0);
  return Math.max(away(x, cx), away(z, cz));
}

/** The blocks a run in this city can begin on. */
export function startBlocks(seed: number): [number, number][] {
  const { camp } = placesOf(seed);
  const inner = MAP.chunkRadius - 1;
  const side = Array.from({ length: inner * 2 + 1 }, (_, i) => i - inner);
  return side.flatMap((cz) => side.map((cx): [number, number] => [cx, cz])).filter(([x, z]) => blocksFromCamp(camp, x, z) >= START.fromCamp);
}

/** Picks the place. `flow` is only borrowed to see where one can walk from there. */
export function pickStart(map: WorldMap, flow: FlowField, rng: Rng): { x: number; z: number } {
  const blocks = startBlocks(map.seed);
  while (blocks.length > 0) {
    const [cx, cz] = blocks.splice(rng.int(0, blocks.length - 1), 1)[0]!;
    const [ox, oz] = [cx * CHUNK_SIZE, cz * CHUNK_SIZE];
    for (let i = 0; i < TRIES; i++) {
      const x = ox + rng.int(0, CHUNK_SIZE - 1) + 0.5;
      const z = oz + rng.int(0, CHUNK_SIZE - 1) + 0.5;
      if (map.blockedAt(x, z, START.room)) continue;
      flow.update(x, z, map);
      const half = CHUNK_SIZE / 2;
      // The middle of each street round the block.
      const streets = [[ox, oz + half], [ox + CHUNK_SIZE, oz + half], [ox + half, oz], [ox + half, oz + CHUNK_SIZE]] as const;
      const open = streets.every(([sx, sz]) => {
        const at = map.findWalkableNear(sx, sz, 3);
        return at !== null && flow.reachable(at.x, at.z);
      });
      if (open) return { x, z };
    }
  }
  return { ...PLAYER_START };
}
