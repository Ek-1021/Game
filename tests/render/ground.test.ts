import { describe, expect, it, vi } from 'vitest';
import { buildGround as lay, groundHeightAt, LETTERED_LANES, SIDEWALK_Y } from '../../src/render/art/ground';
import { MeshBuilder } from '../../src/render/city/mesh-builder';
import { LAYER, PICTURES } from '../../src/render/city/pictures';
import { type BlockKind, CHUNK_SIZE, type ChunkLayout, generateChunk } from '../../src/sim/city-layout';
import { kit } from './city-stuff';

const SEED = 20261216;

/** The chunk's two ground meshes. */
function buildGround(layout: ChunkLayout) {
  const [ground, marks] = [new MeshBuilder(), new MeshBuilder()];
  lay(layout, kit, ground, marks);
  return { ground: ground.build(), marks: marks.build() };
}

/** First chunk of a block kind near the origin. */
function chunkOf(kind: BlockKind) {
  for (let r = 0; r < 12; r++) {
    for (let cx = -r; cx <= r; cx++) {
      for (let cz = -r; cz <= r; cz++) {
        const layout = generateChunk(cx, cz, SEED);
        if (layout.kind === kind) return layout;
      }
    }
  }
  throw new Error(`no ${kind} chunk`);
}

const onRoad = (l: number) => l < 4 || l > 36;

describe('groundHeightAt', () => {
  it('is 0 on asphalt and raised inside the curbs, in any chunk', () => {
    expect(groundHeightAt(2, 20)).toBe(0);
    expect(groundHeightAt(20, 38)).toBe(0);
    expect(groundHeightAt(5, 20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(20, 20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(-1, 20)).toBe(0);
    expect(groundHeightAt(-20, -20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(-37.5, -20)).toBe(0);
  });
});

describe('buildGround', () => {
  it('covers its chunk in chunk-local space, flat on the ground', () => {
    for (const [cx, cz] of [
      [0, 0],
      [3, -2],
      [-5, 7],
    ]) {
      const { ground, marks } = buildGround(generateChunk(cx!, cz!, SEED));
      for (const g of [ground, marks]) {
        // A mark may reach over the chunk's edge: the seam between chunks is no seam in the road.
        const over = g === ground ? 0.2 : 2.6;
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          if (p.getX(i) < -over || p.getX(i) > 40 + over || p.getZ(i) < -over || p.getZ(i) > 40 + over) throw new Error(`outside: ${p.getX(i)}, ${p.getZ(i)}`);
          if (p.getY(i) < -0.05 || p.getY(i) > 0.6) throw new Error(`height ${p.getY(i)}`);
        }
        for (const a of ['normal', 'tint', 'uv', 'surf']) expect(g.getAttribute(a)).toBeDefined();
      }
    }
  });

  it('leaves no ground under building footprints', () => {
    let checked = 0;
    for (let cx = 1; cx < 8; cx++) {
      const layout = generateChunk(cx, 2, SEED);
      if (layout.buildings.length === 0) continue;
      const { ground } = buildGround(layout);
      const p = ground.getAttribute('position');
      const idx = ground.getIndex()!;
      for (const b of layout.buildings) {
        const lx = b.x - cx * 40;
        const lz = b.z - 2 * 40;
        let inside = 0;
        for (let i = 0; i < idx.count; i += 3) {
          const at = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
          const x = at.reduce((sum, v) => sum + p.getX(v), 0) / 3;
          const z = at.reduce((sum, v) => sum + p.getZ(v), 0) / 3;
          if (Math.abs(x - lx) < b.w / 2 - 0.7 && Math.abs(z - lz) < b.d / 2 - 0.7) inside++;
        }
        expect(inside).toBe(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('darkens the ground at the foot of tall things', () => {
    let cx = 1;
    while (generateChunk(cx, 2, SEED).buildings.length === 0) cx++;
    const layout = generateChunk(cx, 2, SEED);
    // Same chunk with nothing standing on it: the only difference is the occupancy.
    const bare = { ...layout, cells: new Uint8Array(layout.cells.length) };
    const grid = (l: ChunkLayout) => {
      const { ground } = buildGround(l);
      const [p, c, n] = [ground.getAttribute('position'), ground.getAttribute('tint'), new Map<string, number>()];
      // The ground's own corners come first and lie on whole metres.
      for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i)},${p.getY(i).toFixed(3)},${p.getZ(i)}`;
        if (Number.isInteger(p.getX(i)) && Number.isInteger(p.getZ(i)) && !n.has(key)) n.set(key, c.getX(i) + c.getY(i) + c.getZ(i));
      }
      return n;
    };
    const lit = grid(bare);
    let darker = 0;
    for (const [key, v] of grid(layout)) {
      const [x, , z] = key.split(',').map(Number) as [number, number, number];
      if (x < 1 || z < 1 || x > 39 || z > 39) continue;
      const tall = [layout.cells[(z - 1) * 40 + x - 1], layout.cells[(z - 1) * 40 + x], layout.cells[z * 40 + x - 1], layout.cells[z * 40 + x]].includes(2);
      const before = lit.get(key);
      if (!tall || before === undefined) continue;
      expect(v).toBeLessThanOrEqual(before + 1e-6);
      if (v < before * 0.96) darker++;
    }
    expect(darker).toBeGreaterThan(10);
  });

  it('gives each kind of block its own surface, with asphalt and pavement around it', () => {
    const want = { plaza: LAYER.plaza, park: LAYER.grass, parking: LAYER.asphalt, rubble: LAYER.rubble, buildings: LAYER.concrete } as const;
    for (const [kind, layer] of Object.entries(want)) {
      const { ground } = buildGround(chunkOf(kind as BlockKind));
      const [p, s] = [ground.getAttribute('position'), ground.getAttribute('surf')];
      const at = (x: number, z: number, y: number): number[] => {
        const out: number[] = [];
        for (let i = 0; i < p.count; i++) if (p.getX(i) === x && p.getZ(i) === z && Math.abs(p.getY(i) - y) < 1e-6) out.push(s.getX(i));
        return out;
      };
      expect(at(20, 1, 0)).toContain(LAYER.asphalt);
      expect(at(20, 5, SIDEWALK_Y)).toContain(LAYER.pavement);
      expect(new Set(Array.from({ length: s.count }, (_, i) => s.getX(i))).has(layer), kind).toBe(true);
    }
  });

  it('keeps what one can walk over low: kerbs, grass, lumps of rubble', () => {
    // Grass grows in the seams of a yard, below the knee; squares and car parks are bare.
    for (const [kind, most] of [['plaza', 0.05], ['parking', 0.05], ['buildings', 0.31]] as const) {
      const p = buildGround(chunkOf(kind)).ground.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > SIDEWALK_Y + most) throw new Error(`${kind}: ${p.getY(i)}`);
    }
    const p = buildGround(chunkOf('rubble')).ground.getAttribute('position');
    let raised = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > SIDEWALK_Y + 0.03) raised++;
    expect(raised).toBeGreaterThan(150);
  });

  it('wears every road: cracks, patches and stains, laid just above the asphalt', () => {
    for (const kind of ['buildings', 'park', 'rubble'] as const) {
      const { marks } = buildGround(chunkOf(kind));
      const [p, s] = [marks.getAttribute('position'), marks.getAttribute('surf')];
      let worn = 0;
      for (let i = 0; i < p.count; i += 4) {
        if (s.getX(i) !== LAYER.marks || p.getY(i) >= SIDEWALK_Y) continue;
        expect(p.getY(i)).toBeGreaterThan(0);
        expect(p.getY(i)).toBeLessThan(0.02);
        worn++;
      }
      expect(worn).toBeGreaterThan(20);
    }
  });

  it('pours the yards in slabs, and draws no seam through a building', () => {
    const joints = ['joint_1', 'joint_2'] as const;
    const layout = chunkOf('buildings');
    const lay = vi.spyOn(MeshBuilder.prototype, 'lay');
    buildGround(layout);
    const seams = lay.mock.calls.filter(([picture]) => joints.some((j) => PICTURES[j] === picture));
    lay.mockRestore();
    expect(seams.length).toBeGreaterThan(30);
    for (const [, x, z] of seams) {
      const inside = layout.buildings.some((b) => Math.abs(x + layout.cx * CHUNK_SIZE - b.x) < b.w / 2 && Math.abs(z + layout.cz * CHUNK_SIZE - b.z) < b.d / 2);
      expect(inside, `${x}, ${z}`).toBe(false);
    }
  });

  it('keeps the marks of the road on the road and those of the pavement inside the kerbs', () => {
    for (const kind of ['buildings', 'park', 'plaza', 'parking', 'rubble'] as const) {
      const p = buildGround(chunkOf(kind)).marks.getAttribute('position');
      for (let i = 0; i < p.count; i += 4) {
        const mid = (f: (k: number) => number) => (f(i) + f(i + 1) + f(i + 2) + f(i + 3)) / 4;
        const [x, z] = [mid((k) => p.getX(k)), mid((k) => p.getZ(k))];
        expect(onRoad(x) || onRoad(z), `${kind} ${x},${z}`).toBe(p.getY(i) < SIDEWALK_Y);
      }
    }
  });

  it('is deterministic', () => {
    const a = buildGround(generateChunk(2, 3, SEED));
    const b = buildGround(generateChunk(2, 3, SEED));
    for (const n of ['ground', 'marks'] as const) {
      expect(Array.from(a[n].getAttribute('tint').array)).toEqual(Array.from(b[n].getAttribute('tint').array));
      expect(Array.from(a[n].getAttribute('position').array)).toEqual(Array.from(b[n].getAttribute('position').array));
    }
  });
});

describe('lettering on the road', () => {
  it('stands in the right-hand lane, upright for who drives in it, with the crossing just ahead', () => {
    const S = 40;
    for (const { x, z, yaw } of LETTERED_LANES) {
      // The way the letters' tops point is the way traffic goes; right of north (-z) is east (+x).
      const [ax, az] = [-Math.round(Math.sin(yaw)), -Math.round(Math.cos(yaw))];
      const [rx, rz] = [-az, ax];
      const centre = (v: number) => (v < S / 2 ? 0 : S);
      expect((x - centre(x)) * Math.abs(rx) * rx + (z - centre(z)) * Math.abs(rz) * rz, `${x},${z}`).toBe(2);
      expect((centre(x) - x) * ax + (centre(z) - z) * az, `${x},${z}`).toBeCloseTo(10.2, 5);
    }
  });
});
