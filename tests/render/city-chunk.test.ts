import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { buildChunkGeometry, PropTemplates } from '../../src/render/city-chunk';
import { triCount } from '../../src/render/art/geo';
import { SIDEWALK_Y } from '../../src/render/art/ground';
import { LAMP_HEADS } from '../../src/render/art/props';
import { CHUNK_SIZE, type ChunkLayout, generateChunk, type PropPlacement } from '../../src/sim/city-layout';

const templates = new PropTemplates({ aoSamples: 4 });

/** An empty chunk (all walkable) at (cx, cz) with the given props and lights. */
function synthetic(cx: number, cz: number, props: PropPlacement[], lights: ChunkLayout['lights'] = []): ChunkLayout {
  return {
    cx,
    cz,
    kind: 'plaza',
    cells: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
    props,
    buildings: [],
    lights,
  };
}

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox as Box3;
}

function glowing(g: BufferGeometry): number[] {
  const glow = g.getAttribute('glow');
  const out: number[] = [];
  for (let i = 0; i < glow.count; i++) if (glow.getX(i) > 0) out.push(i);
  return out;
}

describe('buildChunkGeometry', () => {
  it('builds every layer in chunk-local space', () => {
    for (const [cx, cz] of [
      [0, 0],
      [-3, 2],
      [5, -4],
    ] as const) {
      const g = buildChunkGeometry(generateChunk(cx, cz, 7), templates);
      for (const layer of [g.ground, g.props, g.buildings]) {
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
    const onSidewalk = buildChunkGeometry(synthetic(2, -1, [{ type: 'bench', x: ox + 5, z: oz + 20, rot: 0, variant: 0, scale: 1 }]), templates);
    expect(bounds(onSidewalk.props).min.x).toBeGreaterThan(3);
    const onRoad = buildChunkGeometry(synthetic(2, -1, [{ type: 'bench', x: ox + 2, z: oz + 20, rot: 0, variant: 0, scale: 1 }]), templates);
    // Same model, lifted by exactly the curb height (the model's own feet may dip a hair below y = 0).
    expect(bounds(onSidewalk.props).min.y - bounds(onRoad.props).min.y).toBeCloseTo(SIDEWALK_Y, 5);
    expect(Math.abs(bounds(onRoad.props).min.y)).toBeLessThan(0.01);
  });

  it('puts road markings in the ground layer and puddles in the glass layer', () => {
    const bare = buildChunkGeometry(synthetic(0, 0, []), templates);
    const marked = buildChunkGeometry(
      synthetic(0, 0, [
        { type: 'crosswalk', x: 2, z: 20, rot: 0, variant: 0, scale: 1 },
        { type: 'puddle', x: 20, z: 2, rot: 0, variant: 0, scale: 1 },
      ]),
      templates,
    );
    expect(triCount(marked.ground)).toBeGreaterThan(triCount(bare.ground));
    expect(triCount(marked.props)).toBe(0);
    expect(triCount(marked.glass)).toBeGreaterThan(0);
  });

  it('lights the lamp head only on streetlights whose light spot is on', () => {
    const rot = Math.PI / 2;
    const lamp: PropPlacement = { type: 'streetlight', x: 5, z: 12, rot, variant: 0, scale: 1 };
    const arm = (LAMP_HEADS[0] as { z: number }).z;
    const head = { x: 5 + Math.sin(rot) * arm, z: 12 + Math.cos(rot) * arm };
    const off = buildChunkGeometry(synthetic(0, 0, [lamp], [{ ...head, on: false, kind: 'street' }]), templates);
    expect(glowing(off.props)).toHaveLength(0);
    const on = buildChunkGeometry(synthetic(0, 0, [lamp], [{ ...head, on: true, kind: 'street' }]), templates);
    const lit = glowing(on.props);
    expect(lit.length).toBeGreaterThan(0);
    const pos = on.props.getAttribute('position');
    for (const i of lit) {
      expect(Math.abs(pos.getX(i) - head.x)).toBeLessThan(0.4);
      expect(Math.abs(pos.getZ(i) - head.z)).toBeLessThan(0.4);
      expect(pos.getY(i)).toBeGreaterThan(5);
    }
  });

  it('places buildings and their windows', () => {
    const layout = generateChunk(1, 1, 3);
    const withBuildings = layout.buildings.length > 0 ? layout : generateChunk(2, 1, 3);
    expect(withBuildings.buildings.length).toBeGreaterThan(0);
    const g = buildChunkGeometry(withBuildings, templates);
    expect(triCount(g.buildings)).toBeGreaterThan(500);
    expect(triCount(g.glass)).toBeGreaterThan(20);
  });
});

describe('PropTemplates', () => {
  it('reuses one template per type, variant and size bucket', () => {
    const t = new PropTemplates({ aoSamples: 2 });
    const a = t.get('car', 2, 1);
    expect(t.get('car', 2, 1)).toBe(a);
    expect(t.get('car', 3, 1)).not.toBe(a);
    expect(t.get('wallRuin', 0, 3.05)).toBe(t.get('wallRuin', 0, 3.1));
    expect(t.get('wallRuin', 0, 3.05)).not.toBe(t.get('wallRuin', 0, 4));
    expect(t.size).toBe(4);
  });

  it('bakes ambient occlusion into solid prop templates', () => {
    const plain = new PropTemplates({ aoSamples: 0 });
    const baked = new PropTemplates({ aoSamples: 8 });
    const sum = (g: BufferGeometry) => {
      const c = g.getAttribute('color');
      let s = 0;
      for (let i = 0; i < c.count * 3; i++) s += c.array[i] as number;
      return s;
    };
    expect(sum(baked.get('dumpster', 0, 1))).toBeLessThan(sum(plain.get('dumpster', 0, 1)) * 0.99);
  });
});
