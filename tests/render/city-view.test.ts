import { BufferGeometry, Float32BufferAttribute, type Mesh, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { ChunkGeometry } from '../../src/render/city-chunk';
import type { ChunkBuilder, ChunkRequest } from '../../src/render/city-builders';
import { CityView, CITY_VIEW } from '../../src/render/city-view';
import { QUALITY } from '../../src/render/quality';
import { CHUNK_SIZE } from '../../src/sim/city-layout';
import { Run } from '../../src/sim/run';
import { PLAYER_START } from '../../src/sim/city-layout';

function tiny(): BufferGeometry {
  const g = new BufferGeometry();
  const n = 3;
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

function tinyChunk(key: string, disposed: string[]): ChunkGeometry {
  const g = { ground: tiny(), buildings: tiny(), marks: tiny() };
  g.ground.addEventListener('dispose', () => disposed.push(key));
  return g;
}

/** Fast synchronous stand-in for the real chunk builder that records what it built and what was disposed. */
function fakeBuilder() {
  const built: string[] = [];
  const disposed: string[] = [];
  const build: ChunkBuilder = {
    build(req: ChunkRequest, done: (g: ChunkGeometry) => void) {
      const key = `${req.cx},${req.cz}`;
      built.push(key);
      done(tinyChunk(key, disposed));
    },
  };
  return { build, built, disposed };
}

/** Builder whose results arrive only when the test says so (like the worker). */
function manualBuilder() {
  const calls: { key: string; req: ChunkRequest; done: (g: ChunkGeometry) => void }[] = [];
  const disposed: string[] = [];
  const build: ChunkBuilder = {
    build(req, done) {
      calls.push({ key: `${req.cx},${req.cz}`, req, done });
    },
  };
  const finish = (i: number) => {
    const c = calls[i];
    if (!c) throw new Error(`no build call ${i}`);
    c.done(tinyChunk(c.key, disposed));
  };
  return { build, calls, disposed, finish };
}

function newRun(seed = 1): Run {
  return new Run({ seed, aimMode: 'auto', spawning: false, start: PLAYER_START });
}

describe('CityView', () => {
  it('builds the 3×3 chunks around the survivor at once when a run starts, placed at their origins', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    const run = newRun();
    view.onRunStart(run);
    const pcx = Math.floor(run.player.x / CHUNK_SIZE);
    const pcz = Math.floor(run.player.z / CHUNK_SIZE);
    expect(view.chunkCount).toBe(9);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) expect(view.hasChunk(pcx + dx, pcz + dz)).toBe(true);
    const chunk = view.group.children.find((c) => c.name === `chunk ${pcx + 1},${pcz}`);
    expect(chunk?.position.x).toBe((pcx + 1) * CHUNK_SIZE);
    expect(chunk?.position.z).toBe(pcz * CHUNK_SIZE);
  });

  it('streams at most one new chunk per update, nearest first, and drops chunks left behind', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    view.onRunStart(newRun());
    f.built.length = 0;

    // Survivor walks east into chunk (1, 0): column 2 is needed, column -1 is far behind.
    view.update(60, 20);
    expect(f.built).toEqual(['2,0']);
    expect(f.disposed.sort()).toEqual(['-1,-1', '-1,0', '-1,1']);
    view.update(60, 20);
    view.update(60, 20);
    expect(f.built).toHaveLength(3);
    expect(view.chunkCount).toBe(9);
    view.update(60, 20);
    expect(f.built).toHaveLength(3);
  });

  it('keeps chunks a little past the 3×3 so walking along a border does not rebuild them', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    view.onRunStart(newRun());
    view.update(40 + CITY_VIEW.keepMargin - 1, 20);
    expect(view.hasChunk(-1, 0)).toBe(true);
    view.update(40 + CITY_VIEW.keepMargin + 1, 20);
    expect(view.hasChunk(-1, 0)).toBe(false);
  });

  it('draws the chunks a zoomed-out camera sees beyond the 3×3, and lets them go again', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    view.onRunStart(newRun());
    // In the middle of chunk (0, 0), 50 m to the north on screen: a row more is needed.
    const wide = { minX: -15, maxX: 15, minZ: -66, maxZ: 30 };
    for (let i = 0; i < 12; i++) view.update(20, 20, wide);
    expect(view.hasChunk(0, -2)).toBe(true);
    expect(view.hasChunk(0, 2)).toBe(false);
    expect(view.chunkCount).toBe(10);
    view.update(20, 20);
    expect(view.chunkCount).toBe(9);
  });

  it('replaces the whole city when a new run starts', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    view.onRunStart(newRun(1));
    view.onRunStart(newRun(2));
    expect(f.disposed).toHaveLength(9);
    expect(view.chunkCount).toBe(9);
    expect(view.group.children).toHaveLength(9);
  });

  it('casts the shadows of all that stands whenever shadows are on', () => {
    const f = fakeBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: f.build });
    view.onRunStart(newRun());
    const meshes = () => view.group.children.flatMap((c) => c.children as Mesh[]);
    const byName = (n: string) => meshes().filter((m) => m.name === n);
    view.onQuality(QUALITY.medium);
    expect(byName('buildings').every((m) => m.castShadow === QUALITY.medium.shadows)).toBe(true);
    expect(byName('ground').every((m) => m.receiveShadow && !m.castShadow)).toBe(true);
    // Chunks streamed later follow the current quality too.
    view.onQuality(QUALITY.low);
    view.update(60, 20);
    expect(byName('buildings').every((m) => !m.castShadow)).toBe(true);
  });

  it('adds chunks only when their geometry arrives, one per frame, centre first', () => {
    const m = manualBuilder();
    const view = new CityView(new Scene(), QUALITY.medium, { builder: m.build });
    const run = newRun();
    view.onRunStart(run);
    expect(m.calls).toHaveLength(9);
    const pcx = Math.floor(run.player.x / CHUNK_SIZE);
    const pcz = Math.floor(run.player.z / CHUNK_SIZE);
    expect(m.calls[0]?.key).toBe(`${pcx},${pcz}`);
    expect(m.calls[0]?.req.seed).toBe(run.map.seed);
    expect(view.chunkCount).toBe(0);
    m.finish(0);
    m.finish(1);
    expect(view.chunkCount).toBe(0);
    view.update(run.player.x, run.player.z);
    expect(view.chunkCount).toBe(1);
    view.update(run.player.x, run.player.z);
    expect(view.chunkCount).toBe(2);
    view.update(run.player.x, run.player.z);
    expect(view.chunkCount).toBe(2);
  });

  it('throws away geometry from an earlier run or for a chunk dropped while it was being built', () => {
    const m = manualBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: m.build });
    view.onRunStart(newRun(1));
    view.onRunStart(newRun(2));
    expect(m.calls).toHaveLength(18);
    m.finish(0);
    view.update(20, 20);
    expect(view.chunkCount).toBe(0);
    expect(m.disposed).toHaveLength(1);

    // Survivor runs far away before the chunk at its old position arrives.
    view.update(500, 20);
    m.finish(9);
    view.update(500, 20);
    expect(view.chunkCount).toBe(0);
    expect(m.disposed).toHaveLength(2);
  });

  it('keeps only a few streaming requests in flight and asks again for chunks dropped unfinished', () => {
    const m = manualBuilder();
    const view = new CityView(new Scene(), QUALITY.high, { builder: m.build });
    view.onRunStart(newRun());
    for (let i = 0; i < 9; i++) m.finish(i);
    for (let i = 0; i < 9; i++) view.update(20, 20);
    expect(view.chunkCount).toBe(9);
    view.update(140, 20);
    view.update(140, 20);
    view.update(140, 20);
    expect(m.calls.length - 9).toBe(CITY_VIEW.maxInFlight);
    // Back home before they finish: the old chunks were dropped and must be requested again.
    view.update(20, 20);
    const again = m.calls.slice(9 + CITY_VIEW.maxInFlight).map((c) => c.key);
    expect(again.length).toBeGreaterThan(0);
  });
});
