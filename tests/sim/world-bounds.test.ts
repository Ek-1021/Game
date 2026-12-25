/**
 * The edge of the playable city (W3). Eren: invisible walls the survivor
 * cannot pass, around a city big enough to explore (parking lots, streets,
 * parks, fountains). Beyond the walls the city stays to look at, but nothing
 * walks, appears or rests there; rounds and spit fly over the line.
 */
import { describe, expect, it } from 'vitest';
import { MAP, PLAYER, RUN } from '../../src/config/balance';
import { teleportDebug } from '../../src/app/debug';
import { CHUNK_SIZE, generateChunk, type BlockKind } from '../../src/sim/city-layout';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { chunkInWorld, inWorld, sealChunk, WORLD_MAX, WORLD_MIN } from '../../src/sim/world-bounds';
import { WorldMap } from '../../src/sim/world-map';

const DT = RUN.fixedDt;
const quietRun = (seed = 1) => new Run({ seed, aimMode: 'manual', spawning: false, crates: false });
const walk = (x: number, z: number): InputState => ({ move: { x, z }, aim: null, fire: false });

function stepFor(run: Run, sec: number, input: InputState): void {
  for (let i = 0, n = Math.round(sec / DT); i < n; i++) run.step(DT, input);
}

describe('the playable square', () => {
  it(`is ${2 * MAP.chunkRadius + 1} × ${2 * MAP.chunkRadius + 1} chunks around the start plaza`, () => {
    expect(WORLD_MAX - WORLD_MIN).toBe((2 * MAP.chunkRadius + 1) * CHUNK_SIZE);
    expect(WORLD_MAX - WORLD_MIN).toBeGreaterThanOrEqual(300);
    expect(chunkInWorld(0, 0)).toBe(true);
    expect(chunkInWorld(MAP.chunkRadius, -MAP.chunkRadius)).toBe(true);
    expect(chunkInWorld(MAP.chunkRadius + 1, 0)).toBe(false);
    expect(chunkInWorld(0, -MAP.chunkRadius - 1)).toBe(false);
    expect(inWorld(20, 20)).toBe(true);
    expect(inWorld(WORLD_MAX, 20)).toBe(false);
    expect(inWorld(WORLD_MIN - 0.01, 20)).toBe(false);
  });

  it('holds every kind of place, a fountain included, in every city seed tried', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const kinds = new Set<BlockKind>();
      let fountains = 0;
      search: for (let cx = -MAP.chunkRadius; cx <= MAP.chunkRadius; cx++) {
        for (let cz = -MAP.chunkRadius; cz <= MAP.chunkRadius; cz++) {
          // All found: the rest of this city cannot take any of it away.
          if (kinds.size === 6 && fountains >= 2) break search;
          const c = generateChunk(cx, cz, seed);
          kinds.add(c.kind);
          fountains += c.props.filter((p) => p.type === 'fountain').length;
        }
      }
      expect([...kinds].sort(), `seed ${seed}`).toEqual(['buildings', 'camp', 'park', 'parking', 'plaza', 'rubble']);
      expect(fountains, `seed ${seed}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('a sealed chunk', () => {
  const raw = generateChunk(MAP.chunkRadius + 1, 0, 3);
  const sealed = sealChunk(raw);

  it('keeps everything the renderer draws', () => {
    expect(sealed.props).toBe(raw.props);
    expect(sealed.buildings).toBe(raw.buildings);
    expect(sealed.cells).toBe(raw.cells);
  });

  it('blocks every cell and lists one filling collider in each, besides the ones it had', () => {
    expect(sealed.blocked.every((b) => b === 1)).toBe(true);
    const fill = sealed.colliders.length - 1;
    for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) {
      const items = [...sealed.cellItems.subarray(sealed.cellStart[i]!, sealed.cellStart[i + 1]!)];
      const before = [...raw.cellItems.subarray(raw.cellStart[i]!, raw.cellStart[i + 1]!)];
      expect(items).toEqual([...before, fill]);
    }
  });

  it("stops nothing that flies: the filling collider's top is 0", () => {
    expect(sealed.colliders.at(-1)!.top).toBe(0);
  });
});

describe('the world map at the walls', () => {
  const map = new WorldMap(1);

  it('leaves the chunks inside as they are and seals the ones outside', () => {
    expect(map.chunk(MAP.chunkRadius, 0).blocked.every((b) => b === 1)).toBe(false);
    expect(map.chunk(MAP.chunkRadius + 1, 0).blocked.every((b) => b === 1)).toBe(true);
    expect(map.chunk(-MAP.chunkRadius - 1, -MAP.chunkRadius - 1).blocked.every((b) => b === 1)).toBe(true);
  });

  it('has no walkable cell outside, so no path, spawn, crate or loot can be there', () => {
    for (let z = WORLD_MIN - 6; z < WORLD_MAX + 6; z += 7) {
      expect(map.isWalkable(WORLD_MAX + 0.5, z + 0.5)).toBe(false);
      expect(map.isWalkable(WORLD_MIN - 0.5, z + 0.5)).toBe(false);
      expect(map.isWalkable(z + 0.5, WORLD_MAX + 0.5)).toBe(false);
      expect(map.isWalkable(z + 0.5, WORLD_MIN - 0.5)).toBe(false);
    }
    const near = map.findWalkableNear(WORLD_MAX + 1, 20, 6);
    if (near) expect(inWorld(near.x, near.z)).toBe(true);
  });

  it('lets rounds and spit fly over the line', () => {
    const y = 20.5;
    expect(map.lineOfSight(WORLD_MAX - 1.5, y, WORLD_MAX + 3, y, 1.3)).toBe(map.lineOfSight(WORLD_MAX - 1.5, y, WORLD_MAX - 0.2, y, 1.3));
  });

  it('pushes a body that crosses the line back inside', () => {
    const p = { x: WORLD_MAX + 0.1, z: 20.5 };
    map.resolveCircle(p, PLAYER.radius);
    expect(p.x).toBeLessThanOrEqual(WORLD_MAX - PLAYER.radius + 1e-9);
    const q = { x: WORLD_MIN - 0.1, z: WORLD_MIN - 0.1 };
    map.resolveCircle(q, PLAYER.radius);
    expect(q.x >= WORLD_MIN + PLAYER.radius - 1e-9 || q.z >= WORLD_MIN + PLAYER.radius - 1e-9).toBe(true);
  });
});

describe('the survivor at the walls', () => {
  const edges: [string, number, number, number, number][] = [
    ['east', WORLD_MAX - 4, 20, 1, 0],
    ['west', WORLD_MIN + 4, 20, -1, 0],
    ['south', 20, WORLD_MAX - 4, 0, 1],
    ['north', 20, WORLD_MIN + 4, 0, -1],
  ];

  it.each(edges)('walking %s into the wall stops at the line and goes no further', (_name, x, z, dx, dz) => {
    const run = quietRun();
    teleportDebug(run, x, z);
    stepFor(run, 6, walk(dx, dz));
    const p = run.player;
    expect(inWorld(p.x, p.z)).toBe(true);
    if (dx > 0) expect(p.x).toBeLessThanOrEqual(WORLD_MAX - PLAYER.radius + 1e-6);
    if (dx < 0) expect(p.x).toBeGreaterThanOrEqual(WORLD_MIN + PLAYER.radius - 1e-6);
    if (dz > 0) expect(p.z).toBeLessThanOrEqual(WORLD_MAX - PLAYER.radius + 1e-6);
    if (dz < 0) expect(p.z).toBeGreaterThanOrEqual(WORLD_MIN + PLAYER.radius - 1e-6);
  });

  it('cannot slip out at a corner', () => {
    const run = quietRun();
    teleportDebug(run, WORLD_MAX - 5, WORLD_MAX - 5);
    stepFor(run, 8, walk(Math.SQRT1_2, Math.SQRT1_2));
    expect(inWorld(run.player.x, run.player.z)).toBe(true);
  });
});

describe('zombies and drops near the walls', () => {
  it('a zombie pressed against the wall stays inside', () => {
    const run = quietRun();
    teleportDebug(run, WORLD_MAX - 8, 20);
    const e = run.spawnEnemy('walker', WORLD_MAX - 1, run.player.z);
    e.knockX = 40;
    stepFor(run, 1, walk(0, 0));
    expect(inWorld(e.x, e.z)).toBe(true);
  });

  it('a spawning run near a corner places every zombie and crate inside', () => {
    const run = new Run({ seed: 4, aimMode: 'manual' });
    run.invulnerable = true;
    teleportDebug(run, WORLD_MIN + 6, WORLD_MIN + 6);
    run.debugSkipTo(150);
    for (let i = 0, n = Math.round(30 / DT); i < n; i++) {
      run.step(DT, walk(-1, -1));
      if (run.state === 'levelup') run.choose(0);
    }
    expect(run.enemies.length).toBeGreaterThan(5);
    for (const e of run.enemies) expect(inWorld(e.x, e.z), `zombie at ${e.x.toFixed(1)}, ${e.z.toFixed(1)}`).toBe(true);
    if (run.crate) expect(inWorld(run.crate.x, run.crate.z)).toBe(true);
    for (const o of run.orbs) expect(inWorld(o.x, o.z)).toBe(true);
  });

  it('an orb thrown at the wall bounces back inside', () => {
    const run = quietRun();
    teleportDebug(run, WORLD_MAX - 6, 20);
    const o = run.dropOrb(WORLD_MAX - 0.6, run.player.z + 3, 1);
    expect(o).not.toBeNull();
    o!.vx = 30;
    stepFor(run, 1, walk(0, 0));
    for (const orb of run.orbs) expect(inWorld(orb.x, orb.z)).toBe(true);
  });
});
