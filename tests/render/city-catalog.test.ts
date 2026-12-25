import { Box3, Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { PROP_TYPES, PROP_VARIANTS } from '../../src/render/art/props';
import { buildingGallery, chunkGallery, PROP_CATEGORIES, propGallery } from '../../src/render/art/city-catalog';
import { CityTextures } from '../../src/render/city/textures';
import { kit } from './city-stuff';

function items(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && o.userData.item) out.push(o);
  });
  return out;
}

const stuff = { kit, textures: new CityTextures() };

describe('city galleries for the lab', () => {
  it('files every prop type under exactly one category', () => {
    const all = Object.values(PROP_CATEGORIES).flat();
    expect([...all].sort()).toEqual([...PROP_TYPES].sort());
  });

  it('shows every variant of a category side by side without overlap', () => {
    for (const [cat, types] of Object.entries(PROP_CATEGORIES)) {
      const root = propGallery(cat, stuff);
      root.updateMatrixWorld(true);
      const shown = items(root);
      const expected = types.reduce((n, t) => n + PROP_VARIANTS[t], 0);
      expect(shown.length).toBe(expected);
      const boxes = shown.map((m) => new Box3().setFromObject(m));
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          const overlap = a.min.x < b.max.x && b.min.x < a.max.x && a.min.z < b.max.z && b.min.z < a.max.z;
          expect(overlap, `${cat}: ${shown[i]!.userData.item} / ${shown[j]!.userData.item}`).toBe(false);
        }
      }
    }
  });

  it('shows each building style in three states of ruin', () => {
    for (const style of ['shop', 'apartment', 'tower']) {
      const shown = items(buildingGallery(style, stuff));
      expect(new Set(shown.map((m) => m.userData.item)).size).toBe(3);
    }
  });

  it('builds a whole city block of the asked kind, centred on the origin', () => {
    for (const kind of ['buildings', 'park', 'plaza', 'parking', 'rubble', 'camp']) {
      const root = chunkGallery(kind, stuff);
      expect(root.userData.kind).toBe(kind);
      // Chunk-local [0, 40] lands on [-20, 20]; the ground spans the block.
      const block = root.getObjectByName('ground')!.parent!;
      expect(block.position.toArray()).toEqual([-20, 0, -20]);
      const g = root.getObjectByName('ground') as Mesh;
      g.geometry.computeBoundingBox();
      expect(g.geometry.boundingBox!.max.x).toBeGreaterThanOrEqual(40);
      expect(root.getObjectByName('buildings')).toBeDefined();
    }
  });
});
