import { describe, expect, it } from 'vitest';
import { MAP } from '../../src/config/balance';
import { blockKindFor, CHUNK_SIZE, type ChunkLayout, generateChunk, localIndex, type PropType } from '../../src/sim/city-layout';
import { bounds, propColliders } from '../../src/sim/colliders';
import { BREACHES, CAMP, CHECKPOINT_COUNT, CHECKPOINTS, checkpointAt, FLOOD, placesOf, turned } from '../../src/sim/special-places';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 3);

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
  it('gives every city its camp and its checkpoints, all inside it, a short walk from the start', () => {
    const inCity = (c: number) => Math.abs(c) <= MAP.chunkRadius;
    for (const seed of SEEDS) {
      const { camp, checkpoints } = placesOf(seed);
      const quarters = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => [camp.cx + i!, camp.cz + j!] as const);
      expect(Math.min(...quarters.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z))))).toBe(2);
      for (const [x, z] of quarters) {
        expect(inCity(x) && inCity(z)).toBe(true);
        expect(blockKindFor(x, z, seed)).toBe('camp');
      }
      expect(checkpoints).toHaveLength(CHECKPOINT_COUNT);
      for (const c of checkpoints) {
        const sides = [[c.cx, c.cz], [c.cx + (c.alongX ? 0 : 1), c.cz + (c.alongX ? 1 : 0)]] as const;
        for (const [x, z] of sides) {
          expect(inCity(x) && inCity(z)).toBe(true);
          expect(blockKindFor(x, z, seed), 'no checkpoint in the camp').not.toBe('camp');
        }
        expect(checkpointAt(seed, c.cx, c.cz, c.alongX)).toEqual(c);
      }
      expect(new Set(checkpoints.map((c) => `${c.cx},${c.cz},${c.alongX}`)).size).toBe(CHECKPOINT_COUNT);
      // Two of them watch the streets to its gates.
      const atGate = checkpoints.filter((c) => (c.alongX ? c.cz === camp.cz && (c.cx === camp.cx - 1 || c.cx === camp.cx + 2) : c.cx === camp.cx && (c.cz === camp.cz - 1 || c.cz === camp.cz + 2)));
      expect(atGate).toHaveLength(2);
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

  it('keeps the camp in its four quarters, its things out of each other', () => {
    const boxes = CAMP.map(([type, u, v, yaw = 0, variant = 0]) => ({ what: `${type} at ${u}, ${v}`, u, v, list: at(type, u, v, yaw, variant) }));
    const wrong: string[] = [];
    for (const [i, a] of boxes.entries()) {
      for (const [x0, z0, x1, z1] of a.list) {
        if (Math.max(-x0, -z0, x1, z1) > 36.01) wrong.push(`${a.what} is out on the street`);
        if ((a.u < 0 ? x1 > 0 : x0 < 0) || (a.v < 0 ? z1 > 0 : z0 < 0)) wrong.push(`${a.what} lies across an axis`);
        for (const b of boxes.slice(i + 1)) {
          for (const [u0, v0, u1, v1] of b.list) {
            const deep = Math.min(x1 - u0, u1 - x0, z1 - v0, v1 - z0);
            if (deep > 0.25) wrong.push(`${a.what} in ${b.what}: ${deep.toFixed(2)}`);
          }
        }
      }
    }
    expect([...new Set(wrong)]).toEqual([]);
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

  it('lets a body into the camp by every gate and every breach, and to every corner of it', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const { camp } = placesOf(seed);
      const parts = [0, 1].map((j) => [0, 1].map((i) => generateChunk(camp.cx + i, camp.cz + j, seed)));
      const W = CHUNK_SIZE * 2;
      const free = (x: number, z: number) => freeIn(parts[z < CHUNK_SIZE ? 0 : 1]![x < CHUNK_SIZE ? 0 : 1]!)(x % CHUNK_SIZE, z % CHUNK_SIZE);
      for (const row of parts) {
        for (const chunk of row) {
          expect(chunk.kind).toBe('camp');
          expect(chunk.camp?.camp).toEqual(camp);
          expect(chunk.buildings).toHaveLength(0);
        }
      }
      // From the crossing: wherever somebody two metres wide comes, and wherever anybody at all does.
      const flood = (ok: (x: number, z: number) => boolean) => {
        const seen = new Set<number>();
        const queue = [[CHUNK_SIZE, CHUNK_SIZE]] as [number, number][];
        while (queue.length > 0) {
          const [x, z] = queue.pop()!;
          if (x < 0 || z < 0 || x >= W || z >= W || seen.has(z * W + x) || !ok(x, z)) continue;
          seen.add(z * W + x);
          queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
        }
        return seen;
      };
      // Out by one opening at a time: nothing but its own strip lies open through the wall, and a step aside beyond it.
      const openings: [number, number, number, number][] = [[0, 1, 5, 0], [0, -1, 5, 0], [1, 0, 5, 0], [-1, 0, 5, 0]];
      for (const [u, v] of BREACHES) openings.push(Math.abs(v) > Math.abs(u) ? [0, Math.sign(v), 3, u] : [Math.sign(u), 0, 3, v]);
      for (const [u, v, half, at] of openings) {
        const [dx, dz] = turned(camp, u, v);
        const [mx, mz] = turned(camp, v === 0 ? 0 : at, v === 0 ? at : 0);
        const open = (x: number, z: number) => {
          const [px, pz] = [x + 0.5 - CHUNK_SIZE, z + 0.5 - CHUNK_SIZE];
          const out = px * dx + pz * dz;
          return (Math.max(Math.abs(px), Math.abs(pz)) < 32 || (out > 0 && out < 38 && Math.abs((px - mx) * dz + (pz - mz) * dx) < (out > 34 ? half + 3 : half))) && free(x, z);
        };
        const wide = flood((x, z) => open(x, z) && open(x + 1, z) && open(x, z + 1) && open(x + 1, z + 1));
        const far = Math.max(...[...wide].map((k) => ((k % W) + 1 - CHUNK_SIZE) * dx + (Math.floor(k / W) + 1 - CHUNK_SIZE) * dz));
        expect(far, `seed ${seed}, turned ${camp.turn}: out by ${u}, ${v} at ${at}`).toBeGreaterThanOrEqual(36);
      }
      // Within the wall. (Outside it a stray bin may close off a cell with the wire: nothing is ever put where nobody gets to.)
      const all = flood(free);
      const cut: string[] = [];
      for (let z = 8; z < W - 8; z++) for (let x = 8; x < W - 8; x++) if (free(x, z) && !all.has(z * W + x)) cut.push(`${x - CHUNK_SIZE},${z - CHUNK_SIZE}`);
      expect(cut, `seed ${seed}, turned ${camp.turn}: walled in`).toEqual([]);
    }
  });

  it('puts a light at every light tower', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const { camp } = placesOf(seed);
      let lit = 0;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const chunk = generateChunk(camp.cx + i, camp.cz + j, seed);
        // (a checkpoint on one of its roads brings its own)
        const towers = chunk.props.filter((p) => p.type === 'lightTower');
        const floods = chunk.lights.filter((l) => l.kind === 'flood');
        expect(floods).toHaveLength(towers.length);
        lit += floods.filter((l) => l.on).length;
        for (const t of towers) expect(Math.min(...floods.map((l) => Math.hypot(l.x - t.x, l.z - t.z)))).toBeCloseTo(FLOOD.reach, 5);
      }
      expect(lit).toBeGreaterThanOrEqual(CAMP.filter(([type]) => type === 'lightTower').length);
    }
  });

  it('builds the old city, to the last cone, for a run saved before there were any', () => {
    const army: PropType[] = ['apc', 'tent', 'tank', 'helicopter', 'gabion', 'armySign', 'watchtower', 'lightTower'];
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
