import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { buildChunkGeometry, openables } from '../../src/render/city-chunk';
import { cutCode } from '../../src/render/city/cutaway';
import { LAYER, sizeOf } from '../../src/render/city/pictures';
import { triCount } from '../../src/render/art/geo';
import { SIDEWALK_Y } from '../../src/render/art/ground';
import { LAMP_HEADS } from '../../src/render/art/props';
import { kit } from './city-stuff';
import { assembleChunk, CHUNK_SIZE, type ChunkLayout, generateChunk, type PropPlacement } from '../../src/sim/city-layout';

/** An empty chunk (all walkable) at (cx, cz) with the given props and lights. */
function synthetic(cx: number, cz: number, props: PropPlacement[], lights: ChunkLayout['lights'] = []): ChunkLayout {
  return assembleChunk(cx, cz, 'plaza', new Uint8Array(CHUNK_SIZE * CHUNK_SIZE), props, [], lights);
}

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox as Box3;
}

function glowing(g: BufferGeometry): number[] {
  const surf = g.getAttribute('surf');
  const out: number[] = [];
  for (let i = 0; i < surf.count; i++) if (surf.getW(i) > 0) out.push(i);
  return out;
}

describe('buildChunkGeometry', () => {
  it('builds every layer in chunk-local space', () => {
    for (const [cx, cz] of [
      [0, 0],
      [-3, 2],
      [5, -4],
    ] as const) {
      const g = buildChunkGeometry(generateChunk(cx, cz, 7), kit);
      for (const layer of [g.ground, g.buildings]) {
        const b = bounds(layer);
        expect(b.min.x).toBeGreaterThanOrEqual(-1.5);
        expect(b.max.x).toBeLessThanOrEqual(CHUNK_SIZE + 1.5);
        expect(b.min.z).toBeGreaterThanOrEqual(-1.5);
        expect(b.max.z).toBeLessThanOrEqual(CHUNK_SIZE + 1.5);
        expect(b.min.y).toBeGreaterThanOrEqual(-0.05);
      }
      expect(triCount(g.ground)).toBeGreaterThan(1000);
    }
  });

  it('stands props on the sidewalk height inside the curbs and on the asphalt outside', () => {
    const ox = 2 * CHUNK_SIZE;
    const oz = -CHUNK_SIZE;
    const onSidewalk = buildChunkGeometry(synthetic(2, -1, [{ type: 'bench', x: ox + 5, z: oz + 20, rot: 0, variant: 0, scale: 1 }]), kit);
    expect(bounds(onSidewalk.buildings).min.x).toBeGreaterThan(3);
    const onRoad = buildChunkGeometry(synthetic(2, -1, [{ type: 'bench', x: ox + 2, z: oz + 20, rot: 0, variant: 0, scale: 1 }]), kit);
    // Same model, lifted by exactly the curb height (the model's own feet may dip a hair below y = 0).
    expect(bounds(onSidewalk.buildings).min.y - bounds(onRoad.buildings).min.y).toBeCloseTo(SIDEWALK_Y, 5);
    expect(Math.abs(bounds(onRoad.buildings).min.y)).toBeLessThan(0.01);
  });

  it('lays road markings on the ground as marks, and wets the ground where the layout has a puddle', () => {
    const bare = buildChunkGeometry(synthetic(0, 0, []), kit);
    const marked = buildChunkGeometry(
      synthetic(0, 0, [
        { type: 'crosswalk', x: 2, z: 20, rot: 0, variant: 0, scale: 1 },
        { type: 'puddle', x: 20, z: 2, rot: 0, variant: 0, scale: 1 },
      ]),
      kit,
    );
    expect(triCount(marked.marks)).toBeGreaterThan(triCount(bare.marks));
    expect(triCount(marked.buildings)).toBe(0);
    // The tint's fourth number: 1 dry … 0 under water.
    const dry = (g: BufferGeometry): number => {
      const [p, t] = [g.getAttribute('position'), g.getAttribute('tint')];
      let least = 1;
      for (let i = 0; i < p.count; i++) if (p.getX(i) === 20 && p.getZ(i) === 2) least = Math.min(least, t.getW(i));
      return least;
    };
    expect(dry(marked.ground)).toBeLessThan(0.2);
    expect(dry(marked.ground)).toBeLessThan(dry(bare.ground));
  });

  it('lights the lamp head only on streetlights whose light spot is on', () => {
    const rot = Math.PI / 2;
    const lamp: PropPlacement = { type: 'streetlight', x: 5, z: 12, rot, variant: 0, scale: 1 };
    const arm = (LAMP_HEADS[0] as { z: number }).z;
    const head = { x: 5 + Math.sin(rot) * arm, z: 12 + Math.cos(rot) * arm };
    const off = buildChunkGeometry(synthetic(0, 0, [lamp], [{ ...head, on: false, kind: 'street' }]), kit);
    expect(glowing(off.buildings)).toHaveLength(0);
    const on = buildChunkGeometry(synthetic(0, 0, [lamp], [{ ...head, on: true, kind: 'street' }]), kit);
    const lit = glowing(on.buildings);
    expect(lit.length).toBeGreaterThan(0);
    const pos = on.buildings.getAttribute('position');
    for (const i of lit) {
      expect(Math.abs(pos.getX(i) - head.x)).toBeLessThan(0.4);
      expect(Math.abs(pos.getZ(i) - head.z)).toBeLessThan(0.4);
      expect(pos.getY(i)).toBeGreaterThan(5);
    }
  });

  it('gives every tree its place among what can open, its leaves their turn to go, and its wood none', () => {
    const at = (x: number, variant: number): PropPlacement => ({ type: 'tree', x, z: 20, rot: 1, variant, scale: 1.1 });
    const layout = synthetic(0, 0, [{ type: 'bench', x: 34, z: 34, rot: 0, variant: 0, scale: 1 }, at(8, 0), at(20, 1), at(32, 2)]);
    const things = openables(layout);
    expect(things.map((o) => o.x)).toEqual([8, 20, 32]);
    const g = buildChunkGeometry(layout, kit).buildings;
    const [p, s, uv] = [g.getAttribute('position'), g.getAttribute('surf'), g.getAttribute('uv')];
    things.forEach((o, k) => {
      const turns = new Set<number>();
      let [leaves, outside] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        if (s.getY(i) !== cutCode(k + 1, 'leaf', 0)) continue;
        // On its page bark lies below the leaves.
        if (uv.getY(i) * sizeOf(LAYER.leaves) > 3.02) {
          expect(s.getW(i)).toBe(0);
          continue;
        }
        leaves++;
        turns.add(s.getW(i));
        const reach = Math.hypot(p.getX(i) - o.x, p.getZ(i) - o.z) / (o.w / 2);
        if (reach > 1.1 || p.getY(i) < o.crown! - 0.2 || p.getY(i) > Math.max(...o.tops) + 0.6) outside++;
      }
      expect(turns.has(0)).toBe(false);
      expect(turns.size).toBeGreaterThan(40);
      // The dome the cutaway goes by is the crown that is drawn.
      expect(outside / leaves, `tree ${k}`).toBeLessThan(0.06);
    });
  });

  it('places buildings and what is on their walls', () => {
    const layout = generateChunk(1, 1, 3);
    const withBuildings = layout.buildings.length > 0 ? layout : generateChunk(2, 1, 3);
    expect(withBuildings.buildings.length).toBeGreaterThan(0);
    const g = buildChunkGeometry(withBuildings, kit);
    expect(triCount(g.buildings)).toBeGreaterThan(500);
    const bare = buildChunkGeometry({ ...withBuildings, buildings: [], props: [] }, kit);
    expect(triCount(bare.buildings)).toBe(0);
    // Walls carry the stains; the ground's own marks are of another layer.
    const stains = (m: BufferGeometry) => Array.from({ length: m.getAttribute('surf').count }, (_, i) => m.getAttribute('surf').getX(i)).filter((l) => l === LAYER.stains).length / 4;
    expect(stains(g.marks)).toBeGreaterThan(stains(bare.marks) + 10);
  });
});
