import { describe, expect, it } from 'vitest';
import { parseKit, pieceOf } from '../../../src/render/city/kit';
import { MeshBuilder } from '../../../src/render/city/mesh-builder';
import { LAYER, PICTURES, SURFACES } from '../../../src/render/city/pictures';
import { CUTAWAY } from '../../../src/render/city/cutaway';
import { kit, kitBytes } from '../city-stuff';

/** Pieces that may have more triangles than usual: whole vehicles, trees, tents. */
const BIG: Record<string, number> = { sedan: 1500, hatch: 1500, van_1: 1500, van_2: 1500, burnt: 1750, signal_2: 800, bench: 900, hydrant: 750, dumpster_1: 800, dumpster_2: 1400, tree_1: 1550, tree_2: 1400, tree_3: 1400, deadtree_1: 1400, deadtree_3: 1100, fountain_1: 1500, fountain_2: 1550,
  // The army's: there is one camp in a city, and at most a few of these in a block.
  apc: 4200, patrol: 2800, truck: 2300, tank: 5400, helicopter: 3250, container: 1050, tent_1: 1450, tent_2: 1300, tent_3: 1400, sandbags_1: 1350, sandbags_2: 2200, gabion_2: 750, razor_1: 900, crates_2: 950, crates_3: 750, light_tower: 900, watchtower: 800, luggage_3: 600, windsock: 600 };
/** A heap of rubble is a mound with its lumps, bricks and bars. */
const most = (name: string): number => BIG[name] ?? (name.startsWith('pile_') ? 1300 : 560);

describe('the kit file', () => {
  it('holds whole pieces: indices inside their piece, surfaces that exist, true bounds', () => {
    for (const [name, p] of Object.entries(kit.pieces)) {
      expect(p.indices % 3, name).toBe(0);
      expect(p.indices / 3, `${name} triangles`).toBeLessThanOrEqual(most(name));
      let top = 0;
      for (let k = 0; k < p.indices; k++) top = Math.max(top, p.data.index[p.firstIndex + k]!);
      expect(top, name).toBe(p.count - 1);
      for (let k = p.first; k < p.first + p.count; k++) {
        if (p.data.colour[k * 4 + 3]! >= SURFACES.length) throw new Error(`${name}: surface ${p.data.colour[k * 4 + 3]}`);
        for (let a = 0; a < 3; a++) {
          const v = p.data.position[k * 4 + a]! * p.data.scale;
          if (v < p.min[a]! - 1e-3 || v > p.max[a]! + 1e-3) throw new Error(`${name} out of bounds`);
        }
      }
    }
  });

  it('refuses anything else', () => {
    const junk = kitBytes.slice(0);
    new Uint8Array(junk)[0] = 0;
    expect(() => parseKit(junk)).toThrow('not a kit file');
    expect(() => pieceOf(kit, 'spire')).toThrow('spire');
  });

  it('has a coarser shape of every piece for the shadows, over the same corners', () => {
    let [all, coarse] = [0, 0];
    for (const [name, p] of Object.entries(kit.pieces)) {
      expect(p.shades % 3, name).toBe(0);
      expect(p.shades, name).toBeLessThanOrEqual(p.indices);
      for (let k = 0; k < p.shades; k++) expect(p.data.index[p.firstShade + k]!, name).toBeLessThan(p.count);
      // What is not even ankle-high throws none; everything else does.
      expect(p.shades > 0, `${name}: ${p.max[1] - p.min[1]} m`).toBe(p.max[1] - p.min[1] >= 0.3);
      all += p.indices;
      coarse += p.shades;
    }
    expect(coarse).toBeLessThan(all * 0.6);
  });
});

describe('MeshBuilder', () => {
  /** How well each triangle's winding agrees with its corners' normals (the least of all). */
  function facing(b: MeshBuilder): number {
    const g = b.build();
    const [p, n, i] = [g.getAttribute('position'), g.getAttribute('normal'), g.getIndex()!];
    let least = 1;
    for (let t = 0; t < i.count; t += 3) {
      const [a, c, d] = [i.getX(t), i.getX(t + 1), i.getX(t + 2)];
      const u = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)] as const;
      const v = [p.getX(d) - p.getX(a), p.getY(d) - p.getY(a), p.getZ(d) - p.getZ(a)] as const;
      const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      const len = Math.hypot(...x) || 1;
      least = Math.min(least, (x[0] * n.getX(a) + x[1] * n.getY(a) + x[2] * n.getZ(a)) / len);
    }
    return least;
  }

  it('turns, tips, stretches and mirrors a piece without turning it inside out', () => {
    for (const scale of [1, [1.3, 0.8, 1], [-1, 1, 1]] as const) {
      const b = new MeshBuilder();
      b.piece(pieceOf(kit, 'top_1'), { x: 3, y: 1, z: -2, yaw: 0.7, tip: 0.2, scale });
      expect(facing(b), String(scale)).toBeGreaterThan(0);
    }
  });

  it('winds a quad to face its normal whichever way its corners are given', () => {
    for (const up of [1, -1]) {
      const b = new MeshBuilder();
      b.floor(0, 0, 2, 3, 0, { layer: LAYER.concrete }, [0, 0], up > 0);
      expect(facing(b)).toBeCloseTo(1);
    }
  });

  it('says of every face what opens it, and whether nothing of it is left then', () => {
    const codes = (f: (b: MeshBuilder) => void): number[] => {
      const b = new MeshBuilder(true);
      b.slot = 5;
      f(b);
      const t = b.build().getAttribute('surf');
      return [...new Set(Array.from({ length: t.count }, (_, i) => t.getY(i)))];
    };
    const look = { layer: LAYER.concrete };
    expect(codes((b) => b.floor(0, 0, 9, 3, CUTAWAY.low + 1, look))).toEqual([5 + 64]);
    expect(codes((b) => b.floor(0, 0, 9, 3, 0.1, look))).toEqual([5]);
    // A piece goes as a whole, or is cut through as a whole.
    expect(codes((b) => b.piece(pieceOf(kit, 'top_1'), { x: 0, y: CUTAWAY.low + 1, z: 0, yaw: 0.4 }))).toEqual([5 + 64]);
    expect(codes((b) => b.piece(pieceOf(kit, 'chunk_1'), { x: 0, y: 0, z: 0, yaw: 0 }))).toEqual([5]);
    // Rooms are only there when it is open; the ground keeps its second surface instead.
    expect(codes((b) => ((b.part = 'room'), b.floor(0, 0, 9, 3, 0.1, look)))).toEqual([5 + 128]);
    const ground = new MeshBuilder();
    ground.floor(0, 0, 1, 1, 9, look);
    expect(ground.build().getAttribute('surf').getY(0)).toBe(LAYER.concrete);
  });

  it('packs a corner into 32 bytes: tint as its root, opacity, surface', () => {
    const b = new MeshBuilder();
    b.lay(PICTURES.oil_1, 5, 6, 0.1, 0, { tint: [0.25, 1, 0], extra: 0.5 });
    const g = b.build();
    let size = 0;
    for (const a of Object.values(g.attributes)) size += (a.array as Uint8Array).BYTES_PER_ELEMENT * a.itemSize;
    expect(size).toBe(32);
    const t = g.getAttribute('tint');
    expect([t.getX(0), t.getY(0), t.getZ(0), t.getW(0)].map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 1, 0, 0.5]);
    expect(g.getAttribute('surf').getX(0)).toBe(LAYER.marks);
  });
});
