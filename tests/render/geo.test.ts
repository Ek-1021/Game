import { describe, expect, it } from 'vitest';
import { BufferGeometry, Color, Vector3 } from 'three';
import {
  chamferBox,
  extrudeProfile,
  hull,
  jitter,
  lathe,
  merge,
  mirrorX,
  paint,
  place,
  prism,
  taperBox,
  triCount,
} from '../../src/render/art/geo';
import { bakeAO } from '../../src/render/art/ao';
import { Rng } from '../../src/core/rng';

const RED = 0xc04030;

function bbox(geo: BufferGeometry): { min: Vector3; max: Vector3 } {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  return { min: box.min.clone(), max: box.max.clone() };
}

/** Σ area·n over a closed surface is zero; every stored normal matches the winding. */
function checkClosedAndWound(geo: BufferGeometry, outwardFrom?: Vector3): void {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  const sum = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const cross = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    expect(cross.length()).toBeGreaterThan(1e-9); // no degenerate triangles
    sum.addScaledVector(cross, 0.5);
    n.fromBufferAttribute(nrm, i);
    expect(n.dot(cross.normalize())).toBeGreaterThan(0.999); // normal agrees with winding
    if (outwardFrom) {
      const centre = a.clone().add(b).add(c).divideScalar(3).sub(outwardFrom);
      expect(n.dot(centre)).toBeGreaterThan(0);
    }
  }
  expect(sum.length()).toBeLessThan(1e-4);
}

function colorAt(geo: BufferGeometry, i: number): number {
  const col = geo.getAttribute('color');
  return col.getX(i) + col.getY(i) + col.getZ(i);
}

describe('primitives', () => {
  it('chamferBox spans exactly w × h × d around the origin', () => {
    const g = chamferBox(2, 1, 0.5, 0.1, RED);
    const { min, max } = bbox(g);
    expect(min.x).toBeCloseTo(-1, 5);
    expect(max.x).toBeCloseTo(1, 5);
    expect(min.y).toBeCloseTo(-0.5, 5);
    expect(max.y).toBeCloseTo(0.5, 5);
    expect(min.z).toBeCloseTo(-0.25, 5);
    expect(max.z).toBeCloseTo(0.25, 5);
  });

  it('chamferBox is a closed, outward-facing solid with bevel faces', () => {
    const g = chamferBox(2, 1, 0.5, 0.1, RED);
    checkClosedAndWound(g, new Vector3());
    // 6 faces + 12 bevels + 8 corners → at least 26 planar faces → ≥ 44 triangles
    expect(triCount(g)).toBeGreaterThanOrEqual(44);
  });

  it('chamferBox with zero bevel is a plain box', () => {
    const g = chamferBox(1, 1, 1, 0, RED);
    checkClosedAndWound(g, new Vector3());
    expect(triCount(g)).toBe(12);
  });

  it('taperBox narrows toward the top', () => {
    const g = taperBox(0.4, 0.3, 1, 0.8, 2, 0.05, RED);
    checkClosedAndWound(g, new Vector3());
    const pos = g.getAttribute('position');
    let topMaxX = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0.999) topMaxX = Math.max(topMaxX, Math.abs(pos.getX(i)));
    }
    expect(topMaxX).toBeLessThanOrEqual(0.2 + 1e-6);
    const { min, max } = bbox(g);
    expect(max.x - min.x).toBeCloseTo(1, 5);
    expect(max.y - min.y).toBeCloseTo(2, 5);
  });

  it('prism and lathe are closed and carry the colour', () => {
    for (const g of [prism(6, 0.3, 0.5, 1, RED), lathe([[0, -0.5], [0.4, -0.3], [0.3, 0.4], [0, 0.5]], 8, RED)]) {
      checkClosedAndWound(g, new Vector3());
      const want = new Color(RED);
      const col = g.getAttribute('color');
      expect(col.count).toBe(g.getAttribute('position').count);
      expect(col.getX(0)).toBeCloseTo(want.r, 5);
      expect(col.getY(0)).toBeCloseTo(want.g, 5);
      expect(col.getZ(0)).toBeCloseTo(want.b, 5);
    }
  });

  it('extrudeProfile keeps the outline and centres the depth', () => {
    // An L-shaped (non-convex) profile.
    const g = extrudeProfile([[0, 0], [1, 0], [1, 0.3], [0.3, 0.3], [0.3, 1], [0, 1]], 0.4, 0.04, RED);
    checkClosedAndWound(g);
    const { min, max } = bbox(g);
    expect(min.x).toBeCloseTo(0, 5);
    expect(max.x).toBeCloseTo(1, 5);
    expect(max.y).toBeCloseTo(1, 5);
    expect(min.z).toBeCloseTo(-0.2, 5);
    expect(max.z).toBeCloseTo(0.2, 5);
  });

  it('hull wraps a random point cloud into a closed solid', () => {
    const rng = new Rng(7);
    const pts: [number, number, number][] = [];
    for (let i = 0; i < 14; i++) pts.push([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]);
    checkClosedAndWound(hull(pts, RED));
  });

  it('every primitive carries position, normal, color and glow of equal length', () => {
    const all = [
      chamferBox(1, 1, 1, 0.1, RED),
      taperBox(1, 1, 1, 1, 1, 0.1, RED),
      prism(5, 0.5, 0.5, 1, RED),
      lathe([[0, 0], [0.5, 0.5], [0, 1]], 6, RED),
      extrudeProfile([[0, 0], [1, 0], [0, 1]], 0.2, 0, RED),
    ];
    for (const g of all) {
      const n = g.getAttribute('position').count;
      expect(g.index).toBeNull();
      for (const name of ['normal', 'color', 'glow']) expect(g.getAttribute(name).count).toBe(n);
    }
  });
});

describe('operations', () => {
  it('merge concatenates every vertex and attribute', () => {
    const a = chamferBox(1, 1, 1, 0.1, RED);
    const b = prism(6, 0.2, 0.2, 1, 0x223344);
    const m = merge([a, b]);
    const n = a.getAttribute('position').count + b.getAttribute('position').count;
    for (const name of ['position', 'normal', 'color', 'glow']) expect(m.getAttribute(name).count).toBe(n);
  });

  it('place moves, rotates and scales', () => {
    const g = place(chamferBox(1, 1, 1, 0, RED), { pos: [3, 0, 0], rot: [0, 0, Math.PI / 2], scale: [2, 1, 1] });
    const { min, max } = bbox(g);
    // scaled to 2×1×1 first, then rotated 90° around Z → 1 wide, 2 tall, then moved +3 x
    expect(max.x - min.x).toBeCloseTo(1, 5);
    expect(max.y - min.y).toBeCloseTo(2, 5);
    expect((min.x + max.x) / 2).toBeCloseTo(3, 5);
  });

  it('mirrorX flips the shape but keeps faces outward', () => {
    const g = mirrorX(place(taperBox(0.2, 0.2, 0.6, 0.6, 1, 0.05, RED), { pos: [1, 0, 0] }));
    const { min, max } = bbox(g);
    expect((min.x + max.x) / 2).toBeCloseTo(-1, 5);
    checkClosedAndWound(g, new Vector3(-1, 0, 0));
  });

  it('jitter moves shared corners together so the surface stays closed', () => {
    const g = jitter(chamferBox(1, 1, 1, 0.1, RED), 0.05, new Rng(3));
    checkClosedAndWound(g);
  });

  it('paint recolours only the matching triangles', () => {
    const g = paint(chamferBox(1, 1, 1, 0.1, RED), (_c, n) => n.y > 0.9, 0x00ff00);
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const col = g.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const green = col.getY(i) > 0.9 && col.getX(i) < 0.01;
      expect(green).toBe(nrm.getY(i) > 0.9);
    }
  });
});

describe('bakeAO', () => {
  it('darkens corners tucked against a wall more than open corners', () => {
    const floor = chamferBox(2, 0.2, 2, 0, 0xffffff);
    const wall = place(chamferBox(0.2, 2, 2, 0, 0xffffff), { pos: [-1.1, 0.9, 0] });
    const g = merge([floor, wall]);
    bakeAO(g, { samples: 48, distance: 1.2 });

    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    let inner = -1;
    let outer = -1;
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getY(i) < 0.99 || Math.abs(pos.getY(i) - 0.1) > 1e-3) continue; // floor top only
      if (pos.getX(i) < -0.99) inner = i;
      if (pos.getX(i) > 0.99) outer = i;
    }
    expect(inner).toBeGreaterThanOrEqual(0);
    expect(outer).toBeGreaterThanOrEqual(0);
    expect(colorAt(g, inner)).toBeLessThan(colorAt(g, outer) * 0.85);
    expect(colorAt(g, outer)).toBeGreaterThan(2.5); // open top stays near white
  });

  it('ground plane option shades the bottom of a body', () => {
    const g = place(chamferBox(0.4, 1.6, 0.4, 0, 0xffffff), { pos: [0, 0.8, 0] });
    bakeAO(g, { samples: 48, distance: 0.6, groundY: 0 });
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    let low = 0;
    let high = 0;
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getX(i) < 0.99) continue; // +X side face only
      if (pos.getY(i) < 0.01) low = colorAt(g, i);
      if (pos.getY(i) > 1.59) high = colorAt(g, i);
    }
    expect(low).toBeLessThan(high * 0.85);
  });

  it('leaves glowing vertices untouched', () => {
    const floor = chamferBox(2, 0.2, 2, 0, 0xffffff);
    const wall = place(chamferBox(0.2, 2, 2, 0, 0xffffff), { pos: [-1.1, 0.9, 0] });
    floor.getAttribute('glow').array.fill(1);
    const g = merge([floor, wall]);
    bakeAO(g, { samples: 16, distance: 1.2 });
    const col = g.getAttribute('color');
    const glowCount = floor.getAttribute('position').count;
    for (let i = 0; i < glowCount; i++) expect(col.getX(i)).toBeCloseTo(1, 5);
  });
});
