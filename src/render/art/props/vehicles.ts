/**
 * Abandoned vehicles: sedans and hatchbacks (car), cargo/passenger vans and
 * burnt-out wrecks. Long axis along Z, nose toward +Z, wheels on y = 0.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { extrudeProfile, hull, jitter, limb, merge, paint, place, prism, shade, chamferBox, type Pt2, type Vec3 } from '../geo';
import { TriBuilder } from '../tri-builder';
import { arc, at, box, faceNormal, facePane } from './shared';

type Shape = 'sedan' | 'hatch';

interface CarSpec {
  shape: Shape;
  paint: number;
  burnt: boolean;
}

const BODY_W = 1.74;
const HALF = BODY_W / 2;
const BELT = 0.9;

/** Side outline (z, y) of the lower body with both wheel arches cut out. */
function carProfile(shape: Shape, wf: number, wr: number): Pt2[] {
  const front: Pt2[] = [
    [1.12, 0.93],
    [1.85, 0.84],
    [2.08, 0.72],
    [2.1, 0.46],
    [2.06, 0.3],
  ];
  const bottom: Pt2[] = [...arc(wf, 0.3, 0.45, 0, Math.PI, 6, 0.42), ...arc(wr, 0.3, 0.45, 0, Math.PI, 6, 0.42)];
  const rear: Pt2[] =
    shape === 'sedan'
      ? [
          [-2.04, 0.3],
          [-2.1, 0.42],
          [-2.1, 0.68],
          [-2.03, 0.86],
          [-1.6, 0.92],
        ]
      : [
          [-1.86, 0.3],
          [-1.92, 0.42],
          [-1.93, 0.7],
          [-1.9, 0.92],
        ];
  return [...front, ...bottom, ...rear];
}

interface Cabin {
  base: [number, number];
  roof: [number, number];
  roofY: number;
}

function cabinOf(shape: Shape, burnt: boolean): Cabin {
  const dent = burnt ? 0.07 : 0;
  return shape === 'sedan'
    ? { base: [1.12, -1.55], roof: [0.36, -0.7], roofY: 1.42 - dent }
    : { base: [1.12, -1.86], roof: [0.32, -1.5], roofY: 1.44 - dent };
}

const BASE_HALF = 0.8;
const ROOF_HALF = 0.64;

function wheel(x: number, z: number, r: number, rng: Rng, spec: CarSpec, flat: boolean): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const side = Math.sign(x);
  if (spec.burnt) {
    parts.push(at(prism(10, r, r, 0.2, PAL.rustDark), x, r, z, [0, 0, Math.PI / 2]));
    parts.push(at(prism(6, r * 0.45, r * 0.45, 0.04, PAL.burnt), x + side * 0.1, r, z, [0, 0, Math.PI / 2]));
    return parts;
  }
  const squash = flat ? 0.8 : 1;
  const tire = place(prism(10, r, r, 0.24, PAL.tire), { rot: [0, 0, Math.PI / 2], scale: [1, squash, 1] });
  parts.push(place(tire, { pos: [x, r * squash, z] }));
  if (!rng.chance(0.3)) {
    parts.push(at(prism(8, r * 0.52, r * 0.52, 0.03, PAL.metalLight), x + side * 0.135, r * squash, z, [0, 0, Math.PI / 2]));
  }
  return parts;
}

function buildCar(spec: CarSpec, rng: Rng): BufferGeometry {
  const { shape, burnt } = spec;
  const wf = 1.3;
  const wr = shape === 'sedan' ? -1.32 : -1.2;
  const dy = burnt ? -0.08 : 0;
  const bodyColor = burnt ? PAL.burnt : spec.paint;
  const tone = burnt ? 1 : rng.range(0.86, 1.04);
  const parts: BufferGeometry[] = [];
  const tb = new TriBuilder();

  // Lower body: the side outline extruded across the car.
  let body = place(extrudeProfile(carProfile(shape, wf, wr), BODY_W, 0.07, bodyColor), {
    rot: [0, -Math.PI / 2, 0],
    pos: [0, dy, 0],
  });
  if (burnt) body = jitter(body, 0.02, rng);

  // Cabin: a hull from the beltline rectangle to the roof rectangle.
  const cab = cabinOf(shape, burnt);
  const y0 = BELT + dy;
  const y1 = cab.roofY + dy;
  const corner = (sx: number, top: boolean, front: boolean): Vec3 => [
    sx * (top ? ROOF_HALF : BASE_HALF),
    top ? y1 : y0,
    top ? cab.roof[front ? 0 : 1] : cab.base[front ? 0 : 1],
  ];
  const cabin = hull(
    [
      corner(-1, false, true),
      corner(1, false, true),
      corner(-1, false, false),
      corner(1, false, false),
      corner(-1, true, true),
      corner(1, true, true),
      corner(-1, true, false),
      corner(1, true, false),
    ],
    bodyColor,
  );

  if (burnt) {
    // Paint burnt off the upward faces: rust on hood, roof and trunk.
    paint(body, (_c, n) => n.y > 0.55, PAL.burntRust);
    paint(cabin, (_c, n) => n.y > 0.55, PAL.burntRust);
  } else {
    shade(body, tone);
    shade(cabin, tone);
  }
  parts.push(body, cabin);

  // Glass: windshield, rear window and side windows as panes on the cabin faces.
  const glass = burnt ? PAL.windowDark : PAL.glassCar;
  const windshield = burnt || !rng.chance(0.3) ? glass : PAL.glassBroken;
  const ws: [Vec3, Vec3, Vec3, Vec3] = [corner(-1, false, true), corner(1, false, true), corner(1, true, true), corner(-1, true, true)];
  facePane(tb, ws, 0.06, 0.94, 0.1, 0.9, faceNormal(ws[0], ws[1], ws[2], [0, 0.3, 1]), windshield);
  const rw: [Vec3, Vec3, Vec3, Vec3] = [corner(1, false, false), corner(-1, false, false), corner(-1, true, false), corner(1, true, false)];
  facePane(tb, rw, 0.08, 0.92, 0.12, 0.88, faceNormal(rw[0], rw[1], rw[2], [0, 0.3, -1]), glass);
  const sideSpans: [number, number][] =
    shape === 'sedan'
      ? [
          [0.1, 0.47],
          [0.52, 0.9],
        ]
      : [
          [0.05, 0.3],
          [0.34, 0.62],
          [0.66, 0.92],
        ];
  for (const sx of [-1, 1]) {
    const side: [Vec3, Vec3, Vec3, Vec3] = [corner(sx, false, false), corner(sx, false, true), corner(sx, true, true), corner(sx, true, false)];
    const out = faceNormal(side[0], side[1], side[2], [sx, 0.2, 0]);
    for (const [u0, u1] of sideSpans) facePane(tb, side, u0, u1, 0.14, 0.86, out, glass);
  }

  // Wheels.
  const r = burnt ? 0.24 : 0.33;
  const flatWheel = !burnt && rng.chance(0.2) ? rng.int(0, 3) : -1;
  let k = 0;
  for (const z of [wf, wr]) {
    for (const sx of [-1, 1]) parts.push(...wheel(sx * 0.76, z, r, rng, spec, k++ === flatWheel));
  }

  // Bumpers, lights, grille, plate.
  const rearZ = shape === 'sedan' ? -2.1 : -1.9;
  const bumperColor = burnt ? PAL.rustDark : PAL.bumper;
  parts.push(at(chamferBox(1.76, 0.17, 0.12, 0.03, bumperColor), 0, 0.42 + dy, 2.1));
  parts.push(at(chamferBox(1.76, 0.17, 0.12, 0.03, bumperColor), 0, 0.42 + dy, rearZ));
  const lamp = burnt ? PAL.windowDark : PAL.headlight;
  const tail = burnt ? PAL.windowDark : PAL.taillight;
  for (const sx of [-1, 1]) {
    parts.push(at(box(0.3, 0.1, 0.04, lamp), sx * 0.56, 0.66 + dy, 2.095));
    if (shape === 'sedan') parts.push(at(box(0.32, 0.12, 0.04, tail), sx * 0.58, 0.72 + dy, rearZ - 0.005));
    else parts.push(at(box(0.12, 0.3, 0.04, tail), sx * 0.73, 0.72 + dy, rearZ - 0.025));
  }
  parts.push(at(box(0.6, 0.12, 0.02, PAL.bumper), 0, 0.58 + dy, 2.1));
  if (!burnt) {
    parts.push(at(box(0.4, 0.1, 0.02, PAL.paper), 0, 0.57, rearZ - 0.02));
    for (const sx of [-1, 1]) parts.push(shade(at(box(0.1, 0.07, 0.14, bodyColor), sx * 0.91, 1.0, 1.0), tone));

    // Door seams, side trim and handles on both flanks.
    const seams: [number, number][] =
      shape === 'sedan'
        ? [
            [0.8, 0.38],
            [-0.25, 0.38],
            [-1.1, 0.69],
          ]
        : [
            [0.8, 0.38],
            [-0.3, 0.38],
          ];
    for (const sx of [-1, 1]) {
      const x = sx * (HALF + 0.003);
      const out: Vec3 = [sx, 0, 0];
      for (const [z, yb] of seams) tb.quad([x, yb, z - 0.009], [x, yb, z + 0.009], [x, 0.89, z + 0.009], [x, 0.89, z - 0.009], out, PAL.bumper);
      tb.quad([x, 0.5, -0.95], [x, 0.5, 0.72], [x, 0.555, 0.72], [x, 0.555, -0.95], out, PAL.bumper);
      for (const z of [0.42, -0.62]) tb.quad([x, 0.8, z - 0.07], [x, 0.8, z + 0.07], [x, 0.83, z + 0.07], [x, 0.83, z - 0.07], out, PAL.metalLight);
    }

    // Roof: a rack on some, dirt and leaves on others.
    if (rng.chance(0.3)) {
      for (const z of [cab.roof[0] - 0.12, cab.roof[1] + 0.12]) {
        parts.push(limb([-0.62, y1 + 0.06, z], [0.62, y1 + 0.06, z], 0.022, 0.022, 4, PAL.metalDark));
        for (const sx of [-1, 1]) parts.push(at(box(0.05, 0.06, 0.06, PAL.metalDark), sx * 0.58, y1 + 0.03, z));
      }
    } else if (rng.chance(0.5)) {
      const z0 = rng.range(cab.roof[1] + 0.05, cab.roof[0] - 0.4);
      tb.rect(rng.range(-0.5, -0.1), z0, rng.range(0.1, 0.5), z0 + rng.range(0.2, 0.35), y1 + 0.004, PAL.dirt);
    }
  }
  parts.push(tb.build());
  return merge(parts);
}

export function car(variant: number, rng: Rng): BufferGeometry {
  return buildCar({ shape: variant % 2 === 0 ? 'sedan' : 'hatch', paint: PAL.carPaints[variant % PAL.carPaints.length]!, burnt: false }, rng);
}

export function carBurnt(_variant: number, rng: Rng): BufferGeometry {
  return buildCar({ shape: 'sedan', paint: PAL.burnt, burnt: true }, rng);
}

/** Side outline (z, y) of a van with both wheel arches. */
const VAN_PROFILE: Pt2[] = [
  [2.28, 0.34],
  ...arc(1.55, 0.34, 0.48, 0, Math.PI, 6, 0.46),
  ...arc(-1.55, 0.34, 0.48, 0, Math.PI, 6, 0.46),
  [-2.28, 0.34],
  [-2.33, 0.45],
  [-2.33, 1.96],
  [-2.27, 2.06],
  [1.05, 2.06],
  [1.22, 1.98],
  [1.86, 1.12],
  [2.27, 1.0],
  [2.33, 0.8],
  [2.33, 0.45],
];

export function van(variant: number, rng: Rng): BufferGeometry {
  const color = PAL.carPaints[(variant + 2) % PAL.carPaints.length]!;
  const tone = rng.range(0.88, 1.04);
  const passenger = variant % 2 === 1;
  const parts: BufferGeometry[] = [];
  const tb = new TriBuilder();
  const W = 1.9;
  const hw = W / 2;

  parts.push(shade(place(extrudeProfile(VAN_PROFILE, W, 0.06, color), { rot: [0, -Math.PI / 2, 0] }), tone));

  // Windshield on the slanted face.
  const fi = hw - 0.06;
  const ws: [Vec3, Vec3, Vec3, Vec3] = [
    [-fi, 1.12, 1.86],
    [fi, 1.12, 1.86],
    [fi, 1.98, 1.22],
    [-fi, 1.98, 1.22],
  ];
  const wsN = faceNormal(ws[0], ws[1], ws[2], [0, 0.3, 1]);
  facePane(tb, ws, 0.05, 0.95, 0.07, 0.93, wsN, rng.chance(0.3) ? PAL.glassBroken : PAL.glassCar);

  for (const sx of [-1, 1]) {
    const x = sx * (hw + 0.003);
    const out: Vec3 = [sx, 0, 0];
    // Cab door window, its front edge following the windshield.
    tb.quad([x, 1.22, 0.95], [x, 1.22, 1.69], [x, 1.84, 1.22], [x, 1.84, 0.95], out, PAL.glassCar);
    if (passenger) {
      tb.quad([x, 1.28, -0.55], [x, 1.28, 0.65], [x, 1.8, 0.65], [x, 1.8, -0.55], out, PAL.glassCar);
      tb.quad([x, 1.28, -2.0], [x, 1.28, -0.75], [x, 1.8, -0.75], [x, 1.8, -2.0], out, PAL.glassCar);
    }
    // Door seams: cab door, sliding door on the right.
    const seamZ = sx > 0 ? [0.92, 0.75, -0.65] : [0.92];
    for (const z of seamZ) tb.quad([x, 0.45, z - 0.009], [x, 0.45, z + 0.009], [x, 1.98, z + 0.009], [x, 1.98, z - 0.009], out, PAL.bumper);
    tb.quad([x, 0.56, -2.1], [x, 0.56, 1.8], [x, 0.61, 1.8], [x, 0.61, -2.1], out, PAL.bumper);
    tb.quad([x, 1.05, 0.55], [x, 1.05, 0.7], [x, 1.08, 0.7], [x, 1.08, 0.55], out, PAL.metalLight);
  }

  // Rear: two door windows and the split line.
  const zr = -2.336;
  const back: Vec3 = [0, 0, -1];
  for (const sx of [-1, 1]) tb.quad([sx * 0.06, 1.3, zr], [sx * 0.82, 1.3, zr], [sx * 0.82, 1.86, zr], [sx * 0.06, 1.86, zr], back, PAL.glassCar);
  tb.quad([-0.008, 0.46, zr], [0.008, 0.46, zr], [0.008, 1.95, zr], [-0.008, 1.95, zr], back, PAL.bumper);

  // Wheels, bumpers, lights.
  for (const z of [1.55, -1.55]) {
    for (const sx of [-1, 1]) {
      parts.push(at(prism(10, 0.36, 0.36, 0.26, PAL.tire), sx * 0.8, 0.36, z, [0, 0, Math.PI / 2]));
      if (!rng.chance(0.3)) parts.push(at(prism(8, 0.19, 0.19, 0.03, PAL.metalLight), sx * 0.945, 0.36, z, [0, 0, Math.PI / 2]));
    }
  }
  parts.push(at(chamferBox(1.9, 0.2, 0.1, 0.03, PAL.bumper), 0, 0.44, 2.36));
  parts.push(at(chamferBox(1.9, 0.2, 0.1, 0.03, PAL.bumper), 0, 0.44, -2.36));
  for (const sx of [-1, 1]) {
    parts.push(at(box(0.28, 0.16, 0.04, PAL.headlight), sx * 0.66, 0.72, 2.345));
    parts.push(at(box(0.1, 0.36, 0.04, PAL.taillight), sx * 0.86, 0.95, -2.345));
    parts.push(at(box(0.07, 0.2, 0.12, PAL.bumper), sx * 0.98, 1.45, 1.6));
  }
  parts.push(at(box(0.9, 0.2, 0.03, PAL.bumper), 0, 0.7, 2.345));
  parts.push(at(box(0.4, 0.1, 0.02, PAL.paper), 0, 0.62, -2.345));
  if (rng.chance(0.35)) {
    for (const z of [0.6, -0.6, -1.8]) parts.push(limb([-0.8, 2.13, z], [0.8, 2.13, z], 0.025, 0.025, 4, PAL.metalDark));
    for (const sx of [-1, 1]) parts.push(limb([sx * 0.7, 2.14, 0.8], [sx * 0.7, 2.14, -2.0], 0.02, 0.02, 4, PAL.metalDark));
  }
  parts.push(tb.build());
  return merge(parts);
}
