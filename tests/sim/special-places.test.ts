import { describe, expect, it } from 'vitest';
import { MAP } from '../../src/config/balance';
import { blockKindFor, CHUNK_SIZE, type ChunkLayout, generateChunk, localIndex, type PropType } from '../../src/sim/city-layout';
import { bounds, propColliders } from '../../src/sim/colliders';
import { CAMPS, CHECKPOINT_COUNT, CHECKPOINTS, checkpointAt, FLOOD, placesOf } from '../../src/sim/special-places';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 3);
const MID = CHUNK_SIZE / 2;

/** Can somebody two metres wide walk from one place to the other? Cells are of the world; each says whether it is free. */
function reaches(free: (x: number, z: number) => boolean, w: number, h: number, from: [number, number], to: [number, number]): boolean {
  const fits = (x: number, z: number) => x >= 0 && z >= 0 && x < w - 1 && z < h - 1 && free(x, z) && free(x + 1, z) && free(x, z + 1) && free(x + 1, z + 1);
  const seen = new Uint8Array(w * h);
  const queue: [number, number][] = fits(...from) ? [from] : [];
  while (queue.length > 0) {
    const [x, z] = queue.pop()!;
    if (x === to[0] && z === to[1]) return true;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!fits(x + dx, z + dz) || seen[(z + dz) * w + x + dx]) continue;
      seen[(z + dz) * w + x + dx] = 1;
      queue.push([x + dx, z + dz]);
    }
  }
  return false;
}

const freeIn = (c: ChunkLayout) => (x: number, z: number) => c.blocked[localIndex(x, z)] === 0;

describe('where the special places stand', () => {
  it('gives every city two camps and its checkpoints, all inside it, none on the start', () => {
    for (const seed of SEEDS) {
      const { camps, checkpoints } = placesOf(seed);
      expect(camps.map((c) => c.design)).toEqual(['evacuation', 'base']);
      expect(checkpoints).toHaveLength(CHECKPOINT_COUNT);
      const [near, far] = [camps[0]!, camps[1]!];
      expect(Math.max(Math.abs(near.cx), Math.abs(near.cz))).toBeLessThanOrEqual(2);
      expect(near.cx * far.cx + near.cz * far.cz).toBeLessThan(0);
      for (const c of camps) {
        expect(Math.max(Math.abs(c.cx), Math.abs(c.cz))).toBeGreaterThan(0);
        expect(Math.max(Math.abs(c.cx), Math.abs(c.cz))).toBeLessThanOrEqual(MAP.chunkRadius);
        expect(blockKindFor(c.cx, c.cz, seed)).toBe('camp');
      }
      for (const c of checkpoints) {
        expect(Math.max(Math.abs(c.cx), Math.abs(c.cz), Math.abs(c.cx + (c.alongX ? 0 : 1)), Math.abs(c.cz + (c.alongX ? 1 : 0)))).toBeLessThanOrEqual(MAP.chunkRadius);
        expect(checkpointAt(seed, c.cx, c.cz, c.alongX)).toEqual(c);
      }
      expect(new Set(checkpoints.map((c) => `${c.cx},${c.cz},${c.alongX}`)).size).toBe(CHECKPOINT_COUNT);
    }
  });

  it('moves them from city to city, and always finds them again', () => {
    const first = SEEDS.map((s) => JSON.stringify(placesOf(s)));
    expect(new Set(first).size).toBe(SEEDS.length);
    expect(SEEDS.map((s) => JSON.stringify(placesOf(s)))).toEqual(first);
  });
});

describe('the plans', () => {
  const at = (type: PropType, x: number, z: number, rot: number, variant: number) => propColliders({ type, x, z, rot, variant, scale: 1 }).map(bounds);

  it('keeps each half of a checkpoint on its own side of the road', () => {
    for (const [name, items] of Object.entries(CHECKPOINTS)) {
      for (const [type, t, s, yaw = 0, variant = 0] of items as readonly (readonly [PropType, number, number, number?, number?])[]) {
        for (const [x0, z0, x1, z1] of at(type, t, s, yaw, variant)) {
          const what = `${name}: ${type} at ${t}, ${s}`;
          expect(x0, what).toBeGreaterThan(5);
          expect(x1, what).toBeLessThan(CHUNK_SIZE - 3);
          if (s < 0) expect(z1, what).toBeLessThan(0);
          else expect(z0, what).toBeGreaterThan(0);
          expect(Math.max(Math.abs(z0), Math.abs(z1)), what).toBeLessThan(4);
        }
      }
    }
  });

  it('keeps a camp off the pavement, its things out of each other', () => {
    for (const [name, items] of Object.entries(CAMPS)) {
      const boxes = items.map(([type, u, v, yaw = 0, variant = 0]) => ({ what: `${name}: ${type} at ${u}, ${v}`, type, list: at(type, u, v, yaw, variant) }));
      for (const [i, a] of boxes.entries()) {
        for (const [x0, z0, x1, z1] of a.list) {
          expect(Math.max(-x0, -z0, x1, z1), a.what).toBeLessThan(14.01);
          for (const b of boxes.slice(i + 1)) {
            for (const [u0, v0, u1, v1] of b.list) {
              const deep = Math.min(x1 - u0, u1 - x0, z1 - v0, v1 - z0);
              expect(deep, `${a.what} in ${b.what}`).toBeLessThan(0.25);
            }
          }
        }
      }
    }
  });
});

describe('the places in the city', () => {
  it('lets a body through every checkpoint, along the road', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      for (const c of placesOf(seed).checkpoints) {
        const a = generateChunk(c.cx, c.cz, seed);
        const b = generateChunk(c.cx + (c.alongX ? 0 : 1), c.cz + (c.alongX ? 1 : 0), seed);
        // The two half-roads side by side: 40 m along, 8 m across, without the pavement.
        const free = (t: number, s: number): boolean => {
          const [chunk, across] = s < 4 ? [a, CHUNK_SIZE - 4 + s] : [b, s - 4];
          return freeIn(chunk)(c.alongX ? t : across, c.alongX ? across : t);
        };
        const ends = (t: number) => [0, 1, 2, 3, 4, 5, 6].map((s) => [t, s] as [number, number]).filter(([x, z]) => free(x, z) && free(x + 1, z) && free(x, z + 1) && free(x + 1, z + 1));
        const ok = ends(4).some((from) => ends(34).some((to) => reaches(free, CHUNK_SIZE, 8, from, to)));
        expect(ok, `seed ${seed}: ${JSON.stringify(c)}`).toBe(true);
      }
    }
  });

  it('leaves all four sides of a camp open to its middle', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      for (const c of placesOf(seed).camps) {
        const chunk = generateChunk(c.cx, c.cz, seed);
        expect(chunk.kind).toBe('camp');
        expect(chunk.camp).toEqual(c);
        expect(chunk.buildings).toHaveLength(0);
        for (const gate of [[MID, 6], [MID, 32], [6, MID], [32, MID]] as [number, number][]) {
          const way = [-1, 0, 1].some((k) => reaches(freeIn(chunk), CHUNK_SIZE, CHUNK_SIZE, gate[0] === MID ? [MID + k, gate[1]] : [gate[0], MID + k], [MID, MID]));
          expect(way, `seed ${seed}, ${c.design}, turned ${c.turn}, gate ${gate.join()}`).toBe(true);
        }
      }
    }
  });

  it('puts a light at every light tower', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      for (const c of placesOf(seed).camps) {
        const chunk = generateChunk(c.cx, c.cz, seed);
        // (a checkpoint on one of its roads brings its own)
        const towers = chunk.props.filter((p) => p.type === 'lightTower');
        expect(towers.length).toBeGreaterThan(0);
        const floods = chunk.lights.filter((l) => l.kind === 'flood');
        expect(floods).toHaveLength(towers.length);
        expect(floods.some((l) => l.on)).toBe(true);
        for (const t of towers) expect(Math.min(...floods.map((l) => Math.hypot(l.x - t.x, l.z - t.z)))).toBeCloseTo(FLOOD.reach, 5);
      }
    }
  });

  it('builds the old city, to the last cone, for a run saved before there were any', () => {
    const army: PropType[] = ['apc', 'tent', 'gabion', 'armySign', 'watchtower', 'lightTower'];
    for (const seed of SEEDS.slice(0, 4)) {
      for (let cz = -MAP.chunkRadius; cz <= MAP.chunkRadius; cz++) {
        for (let cx = -MAP.chunkRadius; cx <= MAP.chunkRadius; cx++) {
          const old = generateChunk(cx, cz, seed, false);
          expect(old.kind).not.toBe('camp');
          expect(old.props.some((p) => army.includes(p.type))).toBe(false);
        }
      }
    }
  });
});
