import { Box3, type BufferGeometry, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { CRATE, LOOT_KINDS } from '../../src/config/balance';
import { PAL } from '../../src/config/palette';
import { triCount } from '../../src/render/art/geo';
import { buildCrate, buildLoot, LOOT_SIGNATURE } from '../../src/render/art/models/crate';

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}

function wellFormed(g: BufferGeometry): void {
  expect(g.getAttribute('color')).toBeDefined();
  expect(g.getAttribute('glow')).toBeDefined();
  expect((g.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
}

/** True if some vertex has the hue of `hex` (AO darkens all channels alike, so compare ratios). */
function hasHue(g: BufferGeometry, hex: number, where: (y: number) => boolean = () => true): boolean {
  const want = new Color(hex);
  const col = g.getAttribute('color');
  const pos = g.getAttribute('position');
  const ref = Math.max(want.r, want.g, want.b);
  for (let i = 0; i < col.count; i++) {
    if (!where(pos.getY(i))) continue;
    const r = col.getX(i);
    const gg = col.getY(i);
    const b = col.getZ(i);
    const m = Math.max(r, gg, b);
    if (m < 0.02) continue;
    if (Math.abs(r / m - want.r / ref) < 0.06 && Math.abs(gg / m - want.g / ref) < 0.06 && Math.abs(b / m - want.b / ref) < 0.06) {
      return true;
    }
  }
  return false;
}

describe('supply crate model', () => {
  const crate = buildCrate();

  it('fills the crate collider: 2 × halfLength along x, 2 × halfWidth along z, standing on the ground', () => {
    const b = bounds(crate);
    expect(b.max.x - b.min.x).toBeCloseTo(CRATE.halfLength * 2, 1);
    expect(b.max.z - b.min.z).toBeCloseTo(CRATE.halfWidth * 2, 1);
    expect(b.min.y).toBeGreaterThan(-0.005);
    expect(b.min.y).toBeLessThan(0.01);
    expect(b.max.y).toBeCloseTo(CRATE.height, 1);
  });

  it('is olive wood with a yellow star on the lid', () => {
    expect(hasHue(crate, PAL.crateOlive)).toBe(true);
    expect(hasHue(crate, PAL.crateStar, (y) => y > CRATE.height - 0.03)).toBe(true);
  });

  it('is well formed and cheap', () => {
    wellFormed(crate);
    expect(triCount(crate)).toBeLessThan(1400);
  });
});

describe('loot models', () => {
  it.each(LOOT_KINDS)('%s is small, well formed and carries its signature colour', (kind) => {
    const g = buildLoot(kind);
    wellFormed(g);
    const b = bounds(g);
    expect(b.max.x - b.min.x).toBeLessThan(0.7);
    expect(b.max.z - b.min.z).toBeLessThan(0.7);
    expect(b.max.y - b.min.y).toBeLessThan(0.7);
    expect(hasHue(g, LOOT_SIGNATURE[kind])).toBe(true);
    expect(triCount(g)).toBeLessThan(600);
  });

  it('every kind has its own signature colour', () => {
    expect(new Set(LOOT_KINDS.map((k) => LOOT_SIGNATURE[k])).size).toBe(LOOT_KINDS.length);
  });
});
