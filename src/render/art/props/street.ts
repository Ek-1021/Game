/**
 * Street furniture: jersey barriers, traffic cones, street lamps, traffic
 * signals, benches, hydrants and the parking booth.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { chamferBox, extrudeProfile, glow, lathe, limb, merge, place, prism, shade, taperBox, type Vec3 } from '../geo';
import { TriBuilder } from '../tri-builder';
import { at, box, grounded } from './shared';

// ── jersey barrier ─────────────────────────────────────────────────────────

/** Half-profile x(y) of the barrier's sloped face. */
const BARRIER_PROFILE: [number, number][] = [
  [0.35, 0],
  [0.35, 0.08],
  [0.3, 0.25],
  [0.12, 0.82],
];

export function barrier(_v: number, rng: Rng): BufferGeometry {
  const outline = [...BARRIER_PROFILE.map(([x, y]) => [x, y] as [number, number]), ...BARRIER_PROFILE.slice().reverse().map(([x, y]) => [-x, y] as [number, number])];
  const parts: BufferGeometry[] = [shade(extrudeProfile(outline, 2.0, 0.025, PAL.barrier), rng.range(0.9, 1.05))];
  const tb = new TriBuilder();
  // Reflective stripe band on the steep upper slope, both faces.
  const xAt = (y: number) => 0.3 - ((y - 0.25) * 0.18) / 0.57;
  for (const sx of [-1, 1]) {
    const out: Vec3 = [sx * 0.95, 0.3, 0];
    const lift = 0.006;
    const y0 = 0.5;
    const y1 = 0.62;
    for (const [z0, z1] of [
      [-0.9, -0.1],
      [0.1, 0.9],
    ]) {
      tb.quad(
        [sx * (xAt(y0) + lift), y0, z0!],
        [sx * (xAt(y0) + lift), y0, z1!],
        [sx * (xAt(y1) + lift), y1, z1!],
        [sx * (xAt(y1) + lift), y1, z0!],
        out,
        PAL.barrierStripe,
      );
    }
    // Drain slots at the base.
    for (const z of [-0.55, 0.55]) tb.quad([sx * 0.356, 0.01, z - 0.16], [sx * 0.356, 0.01, z + 0.16], [sx * 0.356, 0.07, z + 0.16], [sx * 0.356, 0.07, z - 0.16], [sx, 0, 0], PAL.metalDark);
  }
  parts.push(tb.build());
  // Lifting loops on top.
  for (const z of [-0.55, 0.55]) {
    parts.push(limb([0, 0.82, z - 0.08], [0, 0.9, z], 0.012, 0.012, 4, PAL.rust));
    parts.push(limb([0, 0.9, z], [0, 0.82, z + 0.08], 0.012, 0.012, 4, PAL.rust));
  }
  return merge(parts);
}

// ── traffic cone ───────────────────────────────────────────────────────────

export function cone(variant: number): BufferGeometry {
  const parts = [
    at(chamferBox(0.38, 0.035, 0.38, 0.01, PAL.cone), 0, 0.0175, 0),
    at(prism(10, 0.105, 0.145, 0.28, PAL.cone), 0, 0.175, 0),
    at(prism(10, 0.075, 0.105, 0.12, PAL.coneStripe), 0, 0.375, 0),
    at(prism(10, 0.025, 0.075, 0.24, PAL.cone), 0, 0.555, 0),
  ];
  const g = merge(parts);
  if (variant === 0) return g;
  // Knocked over: lying on its side, base toward -Z.
  return grounded(place(g, { rot: [Math.PI / 2 - 0.22, 0, 0], pos: [0, 0, 0] }));
}

// ── street lamps ───────────────────────────────────────────────────────────

/**
 * Where each streetlight variant's bulb sits, in model space (it faces +Z).
 * The layout puts a sidewalk lamp's light 1.6 m toward the road.
 */
export const LAMP_HEADS: readonly { y: number; z: number }[] = [
  { y: 5.8, z: 1.6 },
  { y: 6.05, z: 1.6 },
  { y: 4.1, z: 0 },
];

export function streetlight(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const tb = new TriBuilder();
  if (variant === 0) {
    // Classic cobra-head: round tapered pole, curved arm.
    parts.push(at(prism(8, 0.14, 0.18, 0.45, PAL.metalDark), 0, 0.225, 0));
    parts.push(at(prism(8, 0.065, 0.1, 5.4, PAL.metal), 0, 0.45 + 2.7, 0));
    parts.push(limb([0, 5.65, 0], [0, 5.95, 0.45], 0.06, 0.05, 6, PAL.metal));
    parts.push(limb([0, 5.95, 0.45], [0, 5.98, 1.35], 0.05, 0.045, 6, PAL.metal));
    parts.push(at(taperBox(0.24, 0.5, 0.32, 0.62, 0.14, 0.03, PAL.metalDark), 0, 5.89, 1.6));
    tb.quad([-0.13, 5.815, 1.36], [0.13, 5.815, 1.36], [0.13, 5.815, 1.84], [-0.13, 5.815, 1.84], [0, -1, 0], PAL.lampLens);
    // A torn flyer on the pole.
    if (rng.chance(0.5)) parts.push(at(box(0.2, 0.28, 0.01, PAL.paper), 0, 1.6, 0.085, [0.06, 0, 0]));
  } else if (variant === 1) {
    // Square steel pole with a straight arm and a flat LED head.
    parts.push(at(chamferBox(0.36, 0.06, 0.36, 0.015, PAL.metalDark), 0, 0.03, 0));
    parts.push(at(prism(4, 0.06, 0.09, 6.0, PAL.metalLight), 0, 3.06, 0, [0, Math.PI / 4, 0]));
    parts.push(limb([0, 5.85, 0], [0, 6.12, 1.4], 0.045, 0.04, 4, PAL.metalLight));
    parts.push(at(chamferBox(0.3, 0.08, 0.7, 0.02, PAL.metal), 0, 6.11, 1.6));
    tb.quad([-0.12, 6.065, 1.3], [0.12, 6.065, 1.3], [0.12, 6.065, 1.9], [-0.12, 6.065, 1.9], [0, -1, 0], PAL.lampLens);
    parts.push(at(box(0.18, 0.3, 0.12, PAL.metalDark), 0, 1.2, 0.1));
  } else {
    // Park lantern on a cast base.
    parts.push(
      lathe(
        [
          [0, 0],
          [0.2, 0],
          [0.2, 0.08],
          [0.13, 0.2],
          [0.11, 0.6],
          [0.07, 0.7],
          [0, 0.7],
        ],
        8,
        PAL.metalDark,
      ),
    );
    parts.push(at(prism(8, 0.05, 0.06, 3.1, PAL.metalDark), 0, 0.7 + 1.55, 0));
    parts.push(at(prism(8, 0.1, 0.06, 0.1, PAL.metalDark), 0, 3.85, 0));
    parts.push(at(taperBox(0.34, 0.34, 0.24, 0.24, 0.4, 0, PAL.lampLens), 0, 4.1, 0));
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as [number, number][]) {
      parts.push(limb([sx * 0.12, 3.9, sz * 0.12], [sx * 0.17, 4.3, sz * 0.17], 0.012, 0.012, 4, PAL.metalDark));
    }
    parts.push(at(prism(4, 0.02, 0.27, 0.2, PAL.metalDark), 0, 4.4, 0));
    parts.push(at(prism(6, 0.0, 0.03, 0.12, PAL.metalDark), 0, 4.56, 0));
  }
  parts.push(tb.build());
  return merge(parts);
}

/** The glowing part of a lit lamp, in the lamp's model space. */
export function lampGlow(variant: number): BufferGeometry {
  const tb = new TriBuilder();
  if (variant === 0) {
    tb.quad([-0.12, 5.81, 1.38], [0.12, 5.81, 1.38], [0.12, 5.81, 1.82], [-0.12, 5.81, 1.82], [0, -1, 0], PAL.lampWarm, 1);
    return tb.build();
  }
  if (variant === 1) {
    tb.quad([-0.11, 6.06, 1.32], [0.11, 6.06, 1.32], [0.11, 6.06, 1.88], [-0.11, 6.06, 1.88], [0, -1, 0], PAL.lampWarm, 1);
    return tb.build();
  }
  return glow(at(taperBox(0.35, 0.35, 0.25, 0.25, 0.38, 0, PAL.lampWarm), 0, 4.1, 0), 1);
}

// ── traffic signals ────────────────────────────────────────────────────────

function signalHead(): BufferGeometry[] {
  const parts: BufferGeometry[] = [at(chamferBox(0.28, 0.82, 0.24, 0.03, PAL.metalDark), 0, 0, 0)];
  const lenses = [PAL.signalRed, PAL.signalAmber, PAL.signalGreen];
  lenses.forEach((c, i) => {
    const y = 0.25 - i * 0.25;
    parts.push(at(prism(8, 0.085, 0.085, 0.03, c), 0, y, 0.13, [Math.PI / 2, 0, 0]));
    parts.push(at(box(0.22, 0.02, 0.14, PAL.metalDark), 0, y + 0.1, 0.19, [-0.15, 0, 0]));
  });
  return parts;
}

export function trafficLight(variant: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [at(chamferBox(0.34, 0.08, 0.34, 0.02, PAL.metalDark), 0, 0.04, 0)];
  if (variant === 0) {
    parts.push(at(prism(8, 0.06, 0.075, 3.0, PAL.metal), 0, 1.58, 0));
    for (const g of signalHead()) parts.push(place(g, { pos: [0, 2.55, 0.2] }));
    parts.push(at(box(0.2, 0.3, 0.14, PAL.metalDark), 0.11, 1.9, 0, [0, Math.PI / 2, 0]));
    parts.push(at(box(0.1, 0.16, 0.08, PAL.metalLight), 0, 1.05, 0.09));
  } else {
    // Mast arm reaching over the road.
    parts.push(at(prism(8, 0.08, 0.11, 4.6, PAL.metal), 0, 2.38, 0));
    parts.push(limb([0, 4.4, 0], [0, 4.48, 2.7], 0.06, 0.045, 6, PAL.metal));
    parts.push(limb([0, 3.6, 0], [0, 4.42, 1.1], 0.03, 0.03, 4, PAL.metal));
    for (const g of signalHead()) parts.push(place(g, { pos: [0, 3.98, 2.35] }));
    for (const g of signalHead()) parts.push(place(g, { pos: [0, 2.6, 0.18] }));
    parts.push(at(box(0.6, 0.18, 0.03, PAL.signBoard), 0, 4.75, 1.5));
  }
  const g = merge(parts);
  // Some poles were hit and lean.
  return variant === 0 && rng.chance(0.4) ? grounded(place(g, { rot: [0.06, 0, 0.04] })) : g;
}

// ── bench ──────────────────────────────────────────────────────────────────

export function bench(_v: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const missing = rng.chance(0.4) ? rng.int(0, 4) : -1;
  // Cast-iron sides.
  for (const x of [-0.74, 0.74]) {
    parts.push(limb([x, 0, 0.27], [x, 0.44, 0.25], 0.028, 0.026, 4, PAL.metalDark));
    parts.push(limb([x, 0, -0.27], [x, 0.45, -0.21], 0.028, 0.026, 4, PAL.metalDark));
    parts.push(limb([x, 0.45, -0.21], [x, 0.86, -0.33], 0.026, 0.022, 4, PAL.metalDark));
    parts.push(limb([x, 0.43, 0.29], [x, 0.45, -0.23], 0.022, 0.022, 4, PAL.metalDark));
  }
  // Seat and back slats.
  const slats: [number, number, number][] = [
    [0.47, 0.22, 0],
    [0.47, 0.08, 0],
    [0.47, -0.06, 0],
    [0.62, -0.25, -0.28],
    [0.78, -0.3, -0.28],
  ];
  slats.forEach(([y, z, tilt], i) => {
    if (i === missing) return;
    parts.push(shade(at(chamferBox(1.78, 0.04, 0.11, 0.01, PAL.bench), 0, y, z, [tilt, 0, 0]), rng.range(0.85, 1.1)));
  });
  return merge(parts);
}

// ── hydrant ────────────────────────────────────────────────────────────────

export function hydrant(): BufferGeometry {
  return merge([
    lathe(
      [
        [0, 0],
        [0.15, 0],
        [0.15, 0.05],
        [0.11, 0.08],
        [0.11, 0.55],
        [0.13, 0.58],
        [0.13, 0.62],
        [0.1, 0.66],
        [0.06, 0.74],
        [0, 0.76],
      ],
      10,
      PAL.hydrant,
    ),
    at(prism(8, 0.045, 0.045, 0.12, PAL.hydrant), 0.15, 0.45, 0, [0, 0, Math.PI / 2]),
    at(prism(8, 0.045, 0.045, 0.12, PAL.hydrant), -0.15, 0.45, 0, [0, 0, Math.PI / 2]),
    at(prism(8, 0.065, 0.065, 0.1, PAL.hydrant), 0, 0.4, 0.15, [Math.PI / 2, 0, 0]),
    at(prism(6, 0.03, 0.03, 0.04, PAL.metalLight), 0, 0.79, 0),
    at(prism(8, 0.05, 0.05, 0.02, PAL.metalLight), 0, 0.4, 0.205, [Math.PI / 2, 0, 0]),
  ]);
}

// ── parking booth ──────────────────────────────────────────────────────────

export function booth(_v: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [at(chamferBox(2.0, 0.15, 2.0, 0.03, PAL.concrete), 0, 0.075, 0)];
  const tb = new TriBuilder();
  const h0 = 0.15;
  const s = 0.82;
  // Lower panels, posts, roof.
  for (const [x, z, w, d] of [
    [0, s, 1.64, 0.06],
    [0, -s, 1.64, 0.06],
    [s, 0, 0.06, 1.64],
    [-s, 0, 0.06, 1.64],
  ] as [number, number, number, number][]) {
    if (z > 0) {
      // Door side: panel only beside the door.
      parts.push(at(box(0.9, 0.85, 0.06, PAL.shutter), -0.37, h0 + 0.425, z));
    } else {
      parts.push(at(box(w, 0.85, d, PAL.shutter), x, h0 + 0.425, z));
    }
  }
  for (const [x, z] of [
    [-s, -s],
    [s, -s],
    [-s, s],
    [s, s],
  ] as [number, number][]) {
    parts.push(at(box(0.09, 2.15, 0.09, PAL.metalDark), x, h0 + 1.075, z));
  }
  parts.push(at(box(0.06, 2.0, 0.08, PAL.metalDark), 0.08, h0 + 1.0, s));
  parts.push(at(chamferBox(2.3, 0.12, 2.3, 0.03, PAL.metalLight), 0, h0 + 2.21, 0));
  parts.push(at(box(1.2, 0.3, 0.05, PAL.signBoard), 0, h0 + 2.42, 0.6));
  parts.push(at(box(1.5, 0.05, 0.3, PAL.metal), 0, h0 + 1.0, -0.6));
  // Glass band above the panels (one pane smashed out).
  const broken = rng.int(0, 3);
  const panes: [Vec3, Vec3, Vec3, Vec3, Vec3][] = [
    [[-s, 1.02, -s - 0.035], [s, 1.02, -s - 0.035], [s, 2.15, -s - 0.035], [-s, 2.15, -s - 0.035], [0, 0, -1]],
    [[s + 0.035, 1.02, -s], [s + 0.035, 1.02, s], [s + 0.035, 2.15, s], [s + 0.035, 2.15, -s], [1, 0, 0]],
    [[-s - 0.035, 1.02, -s], [-s - 0.035, 1.02, s], [-s - 0.035, 2.15, s], [-s - 0.035, 2.15, -s], [-1, 0, 0]],
    [[-s, 1.02, s + 0.035], [0.05, 1.02, s + 0.035], [0.05, 2.15, s + 0.035], [-s, 2.15, s + 0.035], [0, 0, 1]],
  ];
  panes.forEach(([a, b, c, d, n], i) => tb.quad(a, b, c, d, n, i === broken ? PAL.windowDark : PAL.glassCar));
  parts.push(tb.build());
  return merge(parts);
}
