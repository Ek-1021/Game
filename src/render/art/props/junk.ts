/**
 * Junk and ruin: trash bags, dumpsters, burning barrels, scattered debris,
 * rubble piles and the broken walls left in rubble blocks.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { chamferBox, computeFlatNormals, ellipsoid, extrudeProfile, glow, hull, jitter, lathe, limb, merge, prism, shade, taperBox, type Pt2, type Vec3 } from '../geo';
import { TriBuilder } from '../tri-builder';
import { at, box, clampToGround, rock } from './shared';

export function trashBags(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = [3, 5, 6][variant] ?? 4;
  for (let i = 0; i < n; i++) {
    const rx = rng.range(0.24, 0.34);
    const ry = rng.range(0.2, 0.28);
    const x = rng.range(-0.5, 0.5);
    const z = rng.range(-0.3, 0.3);
    const stacked = i >= 4;
    const y = stacked ? 0.38 : ry * 0.9;
    const color = rng.chance(0.7) ? PAL.trashBag : PAL.trashBagHi;
    const bag = jitter(ellipsoid(rx, ry, rx * 0.9, 6, 4, color), 0.035, rng);
    parts.push(at(bag, x, y, z, [rng.range(-0.25, 0.25), rng.range(0, 6.28), rng.range(-0.2, 0.2)]));
    parts.push(at(prism(5, 0.02, 0.05, 0.09, color), x, y + ry * 0.95, z));
  }
  const tb = new TriBuilder();
  for (let i = 0; i < 2 + variant; i++) {
    const x = rng.range(-0.7, 0.7);
    const z = rng.range(-0.5, 0.5);
    const a = rng.range(0, Math.PI);
    const c = Math.cos(a) * 0.12;
    const s = Math.sin(a) * 0.12;
    tb.poly(
      [
        [x - c, z - s],
        [x + s * 0.7, z - c * 0.7],
        [x + c, z + s],
        [x - s * 0.7, z + c * 0.7],
      ],
      0.012 + i * 0.002,
      PAL.paper,
    );
  }
  if (variant === 2) {
    for (let i = 0; i < 3; i++) parts.push(at(box(0.12, 0.06, 0.09, PAL.paper), rng.range(-0.6, 0.6), 0.03, rng.range(0.25, 0.45), [0, rng.range(0, 3), 0]));
  }
  parts.push(tb.build());
  return clampToGround(merge(parts));
}

export function dumpster(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const tone = rng.range(0.85, 1.05);
  parts.push(shade(at(taperBox(1.76, 1.02, 1.64, 0.92, 1.0, 0.03, PAL.dumpster), 0, 0.65, 0), tone));
  parts.push(at(chamferBox(1.82, 0.06, 1.08, 0.015, PAL.dumpster), 0, 1.17, 0));
  // Lids: both shut, or one standing open against the back.
  const lid = () => chamferBox(0.88, 0.04, 1.06, 0.01, PAL.metalDark);
  parts.push(at(lid(), -0.45, 1.22, 0, [-0.05, 0, 0]));
  if (variant === 0) parts.push(at(lid(), 0.45, 1.22, 0, [-0.03, 0, 0.02]));
  else {
    parts.push(at(lid(), 0.45, 1.75, -0.5, [Math.PI / 2 - 0.08, 0, 0]));
    for (let i = 0; i < 2; i++) parts.push(at(jitter(ellipsoid(0.26, 0.2, 0.24, 6, 4, PAL.trashBag), 0.03, rng), 0.25 + i * 0.4, 1.2, rng.range(-0.15, 0.15)));
  }
  // Fork pockets, wheels.
  for (const z of [-0.5, 0.5]) parts.push(at(box(0.5, 0.16, 0.05, PAL.metalDark), 0, 0.5, z));
  for (const [x, z] of [
    [-0.7, -0.35],
    [0.7, -0.35],
    [-0.7, 0.35],
    [0.7, 0.35],
  ] as [number, number][]) {
    parts.push(at(prism(8, 0.07, 0.07, 0.05, PAL.tire), x, 0.07, z, [0, 0, Math.PI / 2]));
    parts.push(at(box(0.06, 0.1, 0.06, PAL.metalDark), x, 0.13, z));
  }
  // Rust streaks on the front face (it tapers outward with height).
  const tb = new TriBuilder();
  const zAt = (y: number) => 0.46 + ((y - 0.15) * 0.05) / 1.0 + 0.004;
  for (let i = 0; i < 3; i++) {
    const x0 = rng.range(-0.8, 0.6);
    const x1 = x0 + rng.range(0.1, 0.25);
    const y1 = rng.range(0.7, 1.1);
    const y0 = y1 - rng.range(0.3, 0.55);
    tb.quad([x0, y0, zAt(y0)], [x1, y0, zAt(y0)], [x1, y1, zAt(y1)], [x0, y1, zAt(y1)], [0, 0, 1], PAL.rust);
  }
  parts.push(tb.build());
  return merge(parts);
}

export function fireBarrel(_v: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const drum = lathe(
    [
      [0, 0],
      [0.29, 0],
      [0.3, 0.02],
      [0.3, 0.3],
      [0.315, 0.32],
      [0.3, 0.34],
      [0.3, 0.6],
      [0.315, 0.62],
      [0.3, 0.64],
      [0.3, 0.88],
      [0.28, 0.9],
      [0.26, 0.9],
      [0.26, 0.74],
      [0, 0.74],
    ],
    12,
    PAL.rust,
  );
  // Darker, scorched lower half.
  const col = drum.getAttribute('color');
  const pos = drum.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getY(i) < 0.35 ? 0.7 : pos.getY(i) > 0.8 ? 0.55 : 1;
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  parts.push(drum);
  // Glowing coals and flames.
  parts.push(glow(rock(rng, [0, 0.8, 0], [0.24, 0.08, 0.24], PAL.ember, 10), 1));
  const flames: [Vec3, number, number, number][] = [
    [[0, 0.78, 0], 0.17, 0.6, PAL.fire],
    [[0.1, 0.78, 0.06], 0.12, 0.42, PAL.fire],
    [[-0.09, 0.78, -0.05], 0.13, 0.48, PAL.fire],
    [[0.02, 0.8, 0.0], 0.09, 0.34, PAL.lampWarm],
  ];
  for (const [p, r, h, c] of flames) {
    const f = jitter(prism(5, 0, r, h, c), 0.025, rng);
    parts.push(glow(at(f, p[0], p[1] + h / 2, p[2], [rng.range(-0.15, 0.15), rng.range(0, 6.28), rng.range(-0.15, 0.15)]), 1));
  }
  return merge(parts);
}

export function debris(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const tb = new TriBuilder();
  if (variant === 0) {
    for (let i = rng.int(4, 7); i > 0; i--) {
      const stacked = i < 3;
      const b = chamferBox(0.22, 0.07, 0.11, 0.01, rng.chance(0.7) ? PAL.brick : PAL.brickDark);
      parts.push(at(b, rng.range(-0.35, 0.35), stacked ? 0.105 : 0.035, rng.range(-0.3, 0.3), [rng.range(-0.1, 0.1), rng.range(0, 6.28), 0]));
    }
  } else if (variant === 1) {
    parts.push(at(chamferBox(0.22, 0.07, 0.11, 0.01, PAL.brick), -0.4, 0.035, 0));
    for (let i = 0; i < 3; i++) {
      const rot = rng.range(-0.6, 0.6);
      parts.push(shade(at(box(1.2, 0.03, 0.14, PAL.plank), rng.range(-0.15, 0.15), 0.02 + i * 0.035, rng.range(-0.2, 0.2), [0, rot, i === 0 ? 0 : 0.06]), rng.range(0.8, 1.1)));
    }
  } else if (variant === 2) {
    for (let i = 0; i < 5; i++) {
      const x = rng.range(-0.5, 0.5);
      const z = rng.range(-0.4, 0.4);
      const a = rng.range(0, Math.PI);
      const c = Math.cos(a) * 0.15;
      const s = Math.sin(a) * 0.1;
      tb.poly(
        [
          [x - c, z - s],
          [x + s, z - c],
          [x + c, z + s],
          [x - s, z + c],
        ],
        0.008 + i * 0.002,
        PAL.paper,
      );
    }
    parts.push(at(prism(8, 0.035, 0.035, 0.12, PAL.metalLight), 0.2, 0.035, 0.1, [0, 0, Math.PI / 2]));
    parts.push(at(prism(6, 0.04, 0.04, 0.24, PAL.windowGlass), -0.25, 0.04, -0.15, [Math.PI / 2, 0.6, 0]));
  } else {
    for (let i = rng.int(3, 5); i > 0; i--) {
      const r = rng.range(0.1, 0.2);
      parts.push(rock(rng, [rng.range(-0.4, 0.4), r * 0.5, rng.range(-0.35, 0.35)], [r, r * 0.6, r * 0.8], rng.chance(0.6) ? PAL.concrete : PAL.rubbleDark, 8));
    }
  }
  if (tb.triangles > 0) parts.push(tb.build());
  return merge(parts);
}

/** A rubble pile whose footprint is `side` metres square. */
export function rubblePile(variant: number, rng: Rng, side: number): BufferGeometry {
  const s = side;
  const parts: BufferGeometry[] = [];
  const base = variant === 1 ? PAL.brick : PAL.rubble;
  // Main mound: a ring on the ground, a cap of points above.
  const pts: Vec3[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const r = s * rng.range(0.4, 0.47);
    pts.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
  }
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = s * rng.range(0.05, 0.26);
    pts.push([Math.cos(a) * r, s * rng.range(0.18, 0.34), Math.sin(a) * r]);
  }
  const hullMound = jitter(hull(pts, base), [s * 0.025, s * 0.02, s * 0.025], rng);
  // Keep the base on the ground after jittering.
  const p = hullMound.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, 0);
  parts.push(shade(hullMound, rng.range(0.85, 1.0)));
  // Chunks around and on top.
  for (let i = rng.int(4, 7); i > 0; i--) {
    const a = rng.range(0, Math.PI * 2);
    const d = s * rng.range(0.1, 0.36);
    const r = s * rng.range(0.06, 0.11);
    const color = variant === 1 ? (rng.chance(0.6) ? PAL.brick : PAL.brickDark) : rng.chance(0.5) ? PAL.concreteLight : PAL.rubbleDark;
    parts.push(rock(rng, [Math.cos(a) * d, s * rng.range(0.05, 0.22), Math.sin(a) * d], [r, r * 0.7, r], color, 8));
  }
  // A broken slab and bent rebar.
  parts.push(at(chamferBox(s * 0.42, s * 0.05, s * 0.3, 0.01, PAL.concrete), rng.range(-0.1, 0.1) * s, s * 0.16, rng.range(-0.1, 0.1) * s, [rng.range(-0.35, 0.35), rng.range(0, 6.28), rng.range(-0.3, 0.3)]));
  for (let i = 0; i < (variant === 2 ? 3 : 1); i++) {
    const a = rng.range(0, 6.28);
    const from: Vec3 = [Math.cos(a) * s * 0.12, s * 0.2, Math.sin(a) * s * 0.12];
    const to: Vec3 = [Math.cos(a) * s * 0.38, s * rng.range(0.3, 0.5), Math.sin(a) * s * 0.38];
    parts.push(limb(from, to, 0.014, 0.012, 4, PAL.rebar));
  }
  if (variant === 2) parts.push(at(prism(8, s * 0.07, s * 0.07, s * 0.5, PAL.metalDark), 0, s * 0.12, s * 0.2, [0.15, 0.8, Math.PI / 2]));
  // Clamp everything inside the footprint square.
  const g = merge(parts);
  const q = g.getAttribute('position');
  const lim = s * 0.52;
  for (let i = 0; i < q.count; i++) {
    q.setX(i, Math.max(-lim, Math.min(lim, q.getX(i))));
    q.setZ(i, Math.max(-lim, Math.min(lim, q.getZ(i))));
    if (q.getY(i) < 0) q.setY(i, 0);
  }
  q.needsUpdate = true;
  computeFlatNormals(g);
  return g;
}

/** A broken wall `len` metres long along X, 0.5 m thick. */
export function wallRuin(variant: number, rng: Rng, len: number): BufferGeometry {
  const L = len;
  const top: Pt2[] = [];
  const steps = Math.max(4, Math.round(L / 0.7));
  const peak = rng.range(0.3, 0.7);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = -L / 2 + t * L;
    const shape = 1 - Math.abs(t - peak) * 1.4;
    let h = 0.9 + Math.max(0, shape) * rng.range(2.0, 2.6) + rng.range(-0.25, 0.25);
    if (rng.chance(0.18)) h *= 0.6;
    top.push([x, Math.max(0.55, Math.min(3.4, h))]);
  }
  const outline: Pt2[] = [[-L / 2, 0], [L / 2, 0], ...top.slice().reverse()];
  const heightAt = (x0: number, x1: number) => {
    let m = Infinity;
    for (let i = 0; i < top.length - 1; i++) {
      const [ax, ay] = top[i]!;
      const [bx, by] = top[i + 1]!;
      if (bx < x0 || ax > x1) continue;
      m = Math.min(m, ay, by);
    }
    return m;
  };
  const holes: Pt2[][] = [];
  if (variant > 0) {
    const n = variant === 1 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const w = variant === 1 ? 1.0 : 0.6;
      const cx = -L / 2 + L * (n === 1 ? peak : 0.3 + k * 0.4);
      const x0 = Math.max(-L / 2 + 0.5, cx - w / 2);
      const x1 = Math.min(L / 2 - 0.5, x0 + w);
      if (x1 - x0 < 0.4 || heightAt(x0 - 0.2, x1 + 0.2) < 2.4) continue;
      holes.push([
        [x0, 1.0],
        [x1, 1.0],
        [x1, 1.9],
        [x0, 1.9],
      ]);
    }
  }
  const color = variant === 0 ? PAL.brick : variant === 1 ? PAL.plaster : PAL.concrete;
  const parts: BufferGeometry[] = [shade(extrudeProfile(outline, 0.5, 0.03, color), rng.range(0.9, 1.04))];
  // Patches: plaster clinging to brick, brick showing through plaster, stains on concrete.
  const tb = new TriBuilder();
  const patch = variant === 0 ? PAL.plasterDark : variant === 1 ? PAL.brick : PAL.concreteDark;
  for (const sz of [-1, 1]) {
    for (let i = Math.round(L / 2.5); i > 0; i--) {
      const x0 = rng.range(-L / 2 + 0.2, L / 2 - 1.0);
      const x1 = x0 + rng.range(0.4, 1.0);
      const yTop = heightAt(x0, x1) - 0.12;
      if (yTop < 0.5) continue;
      const y0 = rng.range(0.15, Math.max(0.2, yTop - 0.4));
      const y1 = Math.min(yTop, y0 + rng.range(0.3, 0.9));
      const z = sz * 0.254;
      if (holes.some(([a, b, c]) => x1 > a![0] && x0 < b![0] && y1 > a![1] && y0 < c![1])) continue;
      tb.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, sz], patch);
    }
  }
  parts.push(tb.build());
  // Rebar out of concrete tops, bricks at the foot.
  if (variant === 2) {
    for (let i = 0; i < 4; i++) {
      const x = rng.range(-L / 2 + 0.3, L / 2 - 0.3);
      const y = heightAt(x - 0.05, x + 0.05);
      parts.push(limb([x, y - 0.1, rng.range(-0.1, 0.1)], [x + rng.range(-0.2, 0.2), y + rng.range(0.25, 0.5), rng.range(-0.2, 0.2)], 0.014, 0.012, 4, PAL.rebar));
    }
  }
  for (let i = Math.round(L / 1.5); i > 0; i--) {
    const x = rng.range(-L / 2 + 0.3, L / 2 - 0.3);
    const z = rng.chance(0.5) ? rng.range(0.27, 0.34) : -rng.range(0.27, 0.34);
    const c = variant === 0 ? PAL.brick : variant === 1 ? PAL.plaster : PAL.concrete;
    parts.push(rock(rng, [x, 0.05, z], [0.1, 0.07, 0.05], c, 7));
  }
  return merge(parts);
}
