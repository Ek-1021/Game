/**
 * Living and dead greenery, the plaza fountain and concrete planters.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { chamferBox, ellipsoid, jitter, lathe, limb, merge, place, prism, shade, type Pt2, type Vec3 } from '../geo';
import { TriBuilder } from '../tri-builder';
import { at, box, clampToGround, grounded, rock } from './shared';

function foliageCluster(rng: Rng, c: Vec3, r: number, flat: number, color: number): BufferGeometry {
  const g = ellipsoid(r * rng.range(0.9, 1.1), r * flat, r * rng.range(0.9, 1.1), 7, 5, color);
  jitter(g, r * 0.14, rng);
  shade(g, rng.range(0.85, 1.08));
  return at(g, c[0], c[1], c[2], [0, rng.range(0, 6.28), 0]);
}

export function tree(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const leaf = () => (rng.chance(0.65) ? PAL.foliage : PAL.foliageDark);
  if (variant === 1) {
    // Conifer: stacked faceted tiers.
    parts.push(limb([0, 0, 0], [0, 1.3, 0], 0.15, 0.11, 6, PAL.bark));
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const rb = 1.5 - t * 0.95;
      const h = 1.5 - t * 0.35;
      const y = 1.0 + i * 0.95 + h / 2;
      const g = jitter(prism(7, rb * 0.25, rb, h, PAL.foliageDark), 0.08, rng);
      parts.push(at(shade(g, rng.range(0.85, 1.05)), rng.range(-0.08, 0.08), y, rng.range(-0.08, 0.08), [0, rng.range(0, 6.28), 0]));
    }
    return merge(parts);
  }
  if (variant === 2) {
    // Wide plane tree: forked trunk, flattened crown.
    parts.push(limb([0, 0, 0], [0.05, 1.7, 0], 0.2, 0.15, 7, PAL.bark));
    const forks: Vec3[] = [
      [-1.0, 3.0, 0.3],
      [0.9, 3.1, -0.2],
      [0.2, 3.3, 0.9],
    ];
    for (const f of forks) parts.push(limb([0.05, 1.65, 0], f, 0.13, 0.07, 6, PAL.bark));
    const crown: [Vec3, number][] = [
      [[-1.1, 3.4, 0.3], 1.4],
      [[1.0, 3.5, -0.3], 1.4],
      [[0.1, 3.8, 0.8], 1.3],
      [[0.0, 3.9, -0.8], 1.2],
      [[0.2, 4.3, 0.0], 1.1],
    ];
    for (const [c, r] of crown) parts.push(foliageCluster(rng, c, r, 0.55, leaf()));
    return merge(parts);
  }
  // Round broadleaf.
  parts.push(limb([0, 0, 0], [0.06, 1.7, 0.02], 0.17, 0.12, 7, PAL.bark));
  const n = rng.int(4, 6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = i === 0 ? 0 : rng.range(0.6, 1.0);
    const c: Vec3 = [Math.cos(a) * d, i === 0 ? 3.6 : rng.range(2.6, 3.4), Math.sin(a) * d];
    if (i > 0 && i < 3) parts.push(limb([0.06, 1.6, 0.02], [c[0] * 0.8, c[1] - 0.4, c[2] * 0.8], 0.09, 0.05, 5, PAL.bark));
    parts.push(foliageCluster(rng, c, i === 0 ? 1.25 : rng.range(0.85, 1.15), 0.85, leaf()));
  }
  return merge(parts);
}

function branch(parts: BufferGeometry[], rng: Rng, from: Vec3, dir: Vec3, len: number, r: number, depth: number): void {
  const to: Vec3 = [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len];
  parts.push(limb(from, to, r, r * 0.65, depth > 1 ? 6 : 4, PAL.deadWood));
  if (depth <= 0) return;
  const kids = depth > 1 ? 2 : rng.int(1, 3);
  for (let i = 0; i < kids; i++) {
    const a = rng.range(0, Math.PI * 2);
    const spread = rng.range(0.35, 0.75);
    let d: Vec3 = [dir[0] + Math.cos(a) * spread, dir[1] + 0.15, dir[2] + Math.sin(a) * spread];
    const l = Math.hypot(...d);
    d = [d[0] / l, d[1] / l, d[2] / l];
    branch(parts, rng, to, d, len * rng.range(0.55, 0.75), r * 0.62, depth - 1);
  }
}

export function deadTree(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (variant === 1) {
    // Snapped trunk with its top lying flat beside it: one log along +Z and two
    // twigs, all resting on the ground so the collision box can follow the log.
    parts.push(jitter(limb([0, 0, 0], [0.05, 1.5, 0], 0.22, 0.17, 7, PAL.deadWood), 0.03, rng));
    parts.push(rock(rng, [0.05, 1.5, 0], [0.18, 0.12, 0.16], PAL.deadWood, 8));
    parts.push(jitter(limb([0.5, 0.17, 0.32], [0.5, 0.14, 2.7], 0.17, 0.14, 6, PAL.deadWood), 0.015, rng));
    parts.push(limb([0.55, 0.12, 1.3], [1.15, 0.06, 1.75], 0.06, 0.03, 4, PAL.deadWood));
    parts.push(limb([0.45, 0.1, 2.0], [-0.05, 0.05, 2.45], 0.05, 0.03, 4, PAL.deadWood));
    return clampToGround(merge(parts));
  }
  const lean: Vec3 = variant === 2 ? [0.32, 0.95, 0.1] : [0.03, 1, 0];
  const l = Math.hypot(...lean);
  branch(parts, rng, [0, 0, 0], [lean[0] / l, lean[1] / l, lean[2] / l], variant === 2 ? 2.2 : 2.6, 0.18, 3);
  return clampToGround(merge(parts));
}

export function bush(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = 3 + variant;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const d = i === 0 ? 0 : rng.range(0.25, 0.45);
    const r = i === 0 ? 0.55 : rng.range(0.32, 0.45);
    const color = variant === 2 ? PAL.foliageDry : rng.chance(0.6) ? PAL.foliage : PAL.foliageDark;
    const g = jitter(ellipsoid(r, r * 0.75, r, 6, 4, color), r * 0.15, rng);
    parts.push(at(shade(g, rng.range(0.85, 1.05)), Math.cos(a) * d, r * 0.62, Math.sin(a) * d, [0, rng.range(0, 6.28), 0]));
  }
  return clampToGround(merge(parts));
}

export function fountain(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const basin = lathe(
    [
      [0, 0],
      [3.05, 0],
      [3.05, 0.42],
      [2.98, 0.55],
      [2.66, 0.55],
      [2.6, 0.25],
      [0, 0.25],
    ],
    24,
    PAL.stone,
  );
  parts.push(basin);
  const pedestal = lathe(
    [
      [0, 0.25],
      [0.45, 0.25],
      [0.45, 0.4],
      [0.28, 0.5],
      [0.22, 1.3],
      [0.3, 1.4],
      [0, 1.4],
    ],
    12,
    PAL.stone,
  );
  const bowlProfile: Pt2[] = [
    [0, 1.35],
    [0.3, 1.35],
    [1.0, 1.6],
    [1.15, 1.75],
    [1.05, 1.78],
    [0.3, 1.62],
    [0, 1.62],
  ];
  const tb = new TriBuilder();
  const disc = (r: number, y: number, color: number, n = 24) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push([Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);
    tb.poly(pts, y, color);
  };
  if (variant === 0) {
    parts.push(pedestal);
    parts.push(lathe(bowlProfile, 16, PAL.stone));
    parts.push(
      lathe(
        [
          [0, 1.6],
          [0.14, 1.6],
          [0.1, 2.1],
          [0.16, 2.2],
          [0, 2.35],
        ],
        8,
        PAL.stone,
      ),
    );
    disc(2.63, 0.42, PAL.water);
    disc(0.98, 1.7, PAL.water, 16);
  } else {
    // Dry and broken: the upper bowl toppled into the basin.
    parts.push(place(pedestal, { scale: [1, 0.72, 1], pos: [0, 0.07, 0] }));
    parts.push(rock(rng, [0, 1.08, 0], [0.26, 0.1, 0.26], PAL.stone, 9, 0.02));
    const toppled = grounded(place(lathe(bowlProfile, 16, PAL.stone), { rot: [0.95, 0, 0.25] }));
    parts.push(place(toppled, { pos: [0.9, 0.25, 1.2] }));
    disc(2.63, 0.27, PAL.dirt);
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, 6.28);
      const d = rng.range(0.7, 2.3);
      parts.push(rock(rng, [Math.cos(a) * d, 0.3, Math.sin(a) * d], [0.18, 0.12, 0.15], rng.chance(0.5) ? PAL.stone : PAL.rubble, 8));
    }
  }
  // Grime ring at the foot of the basin.
  for (const g of [basin]) {
    const col = g.getAttribute('color');
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < 0.12) col.setXYZ(i, col.getX(i) * 0.72, col.getY(i) * 0.75, col.getZ(i) * 0.7);
    }
  }
  parts.push(tb.build());
  return merge(parts);
}

export function planter(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const s = 1.7;
  const t = 0.14;
  const h = 0.6;
  for (const [x, z, w, d] of [
    [0, (s - t) / 2, s, t],
    [0, -(s - t) / 2, s, t],
    [(s - t) / 2, 0, t, s - 2 * t],
    [-(s - t) / 2, 0, t, s - 2 * t],
  ] as [number, number, number, number][]) {
    parts.push(at(chamferBox(w, h, d, 0.025, PAL.concrete), x, h / 2, z));
  }
  parts.push(at(box(s - 2 * t, 0.08, s - 2 * t, PAL.dirt), 0, h - 0.16, 0));
  if (variant === 0) {
    parts.push(place(bush(0, rng), { pos: [0, h - 0.2, 0], scale: 0.95 }));
  } else {
    for (let i = 0; i < 7; i++) {
      const x = rng.range(-0.5, 0.5);
      const z = rng.range(-0.5, 0.5);
      parts.push(limb([x, h - 0.12, z], [x + rng.range(-0.25, 0.25), h + rng.range(0.25, 0.6), z + rng.range(-0.25, 0.25)], 0.02, 0.008, 3, PAL.foliageDry));
    }
    parts.push(at(prism(8, 0.05, 0.04, 0.12, PAL.paper), 0.35, h - 0.06, -0.2, [1.3, 0, 0.4]));
  }
  return merge(parts);
}
