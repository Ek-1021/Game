/** The supply crate and its loot: the model files themselves, and how a gun is laid down as loot. */
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { Box3, type BufferGeometry, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CRATE, LOOT_KINDS, WEAPON_IDS } from '../../src/config/balance';
import { PAL } from '../../src/config/palette';
import { gunAsLoot, LOOT_POSE, LOOT_SIGNATURE, SUPPLY_ITEMS, supplyFile } from '../../src/render/art/models/supply-rack';
import { gunModel, MODEL_DIR, supplyModel, triangles } from './support/cast';

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}

/** Finite, its texture coordinates on the atlas, its normals of length one, its triangles all of some size. */
function wellFormed(g: BufferGeometry): void {
  const [p, n, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < p.count; i++) {
    expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
    expect(Math.abs(a.fromBufferAttribute(n, i).length() - 1)).toBeLessThan(0.03);
    if (uv.getX(i) < 0 || uv.getX(i) > 1 || uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error(`vertex ${i} is off the atlas`);
  }
  const index = g.getIndex()!;
  let flipped = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i));
    b.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
    if (b.cross(c).dot(a.fromBufferAttribute(n, index.getX(i))) < 0) flipped++;
  }
  // The odd sliver on a rounded edge may lean the wrong way; a face turned inside out shows as many.
  expect(flipped / (index.count / 3)).toBeLessThan(0.01);
}

describe('supply crate model', () => {
  const crate = supplyModel('crate');

  it('fills the crate collider: 2 × halfLength along x, 2 × halfWidth along z, standing on the ground', () => {
    const b = bounds(crate);
    expect(b.max.x - b.min.x).toBeCloseTo(CRATE.halfLength * 2, 1);
    expect(b.max.z - b.min.z).toBeCloseTo(CRATE.halfWidth * 2, 1);
    expect(Math.abs(b.min.y)).toBeLessThan(0.01);
    expect(b.max.y).toBeCloseTo(CRATE.height, 1);
  });

  it('is well formed, and one of it is less than two zombies near the camera', () => {
    wellFormed(crate);
    expect(triangles(crate)).toBeLessThan(5500);
  });
});

describe('loot models', () => {
  it.each(SUPPLY_ITEMS.filter((i) => i !== 'crate'))('%s is well formed, stands on its lowest point and is of a size with the others', (item) => {
    const g = supplyModel(item);
    wellFormed(g);
    const b = bounds(g);
    const size = b.getSize(new Vector3());
    expect(Math.abs(b.min.y)).toBeLessThan(0.02);
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(0.7);
    expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.25);
    expect(triangles(g)).toBeLessThan(5500);
  });

  it('every kind has a signature colour of its own, and none is the spit\u2019s', () => {
    const hsl = (hex: number) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 });
    expect(new Set(LOOT_KINDS.map((k) => LOOT_SIGNATURE[k])).size).toBe(LOOT_KINDS.length);
    const spit = hsl(PAL.acid);
    for (const k of LOOT_KINDS) {
      const c = hsl(LOOT_SIGNATURE[k]);
      const near = Math.min(Math.abs(c.h - spit.h), 1 - Math.abs(c.h - spit.h)) < 0.06;
      expect(near && c.s > 0.5, k).toBe(false);
    }
    // Ice is pale: next to no colour in it, where the spit is all colour.
    for (const ice of [PAL.frost, PAL.frostDeep]) expect(hsl(ice).s).toBeLessThan(spit.s * 0.55);
    expect(Object.keys(LOOT_POSE).sort()).toEqual([...LOOT_KINDS].sort());
  });

  it('lays every gun on its side, level, of a size with the other loot, the longer gun the longer', () => {
    const laid = (id: (typeof WEAPON_IDS)[number]) => {
      const g = gunModel(id).clone().applyMatrix4(gunAsLoot(gunModel(id)));
      return bounds(g).getSize(new Vector3());
    };
    for (const id of WEAPON_IDS) {
      const s = laid(id);
      expect(s.x, id).toBeGreaterThan(0.38);
      expect(s.x, id).toBeLessThan(0.7);
      // Flat: its thickness up, its height along the ground.
      expect(s.y, id).toBeLessThan(s.x);
      expect(bounds(gunModel(id).clone().applyMatrix4(gunAsLoot(gunModel(id)))).min.y, id).toBeCloseTo(0, 3);
    }
    expect(laid('sniper').x).toBeGreaterThan(laid('pistol').x);
  });

  it('comes to little: the crate, all the loot, their pictures and the ice', () => {
    const files = [...SUPPLY_ITEMS.map((i) => `${supplyFile(i)}.snm`), 'loot_col.webp', 'loot_nrm.jpg', 'loot_orm.jpg', 'frost.webp'];
    expect(files.reduce((n, f) => n + statSync(join(MODEL_DIR, f)).size, 0)).toBeLessThan(1.2e6);
  });
});
