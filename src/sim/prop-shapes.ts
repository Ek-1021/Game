/**
 * Collision shapes of the city props, in model space (+Z forward, metres,
 * standing on the ground). They follow the models the renderer draws:
 * tests/render/prop-shapes.test.ts builds each model from the same template
 * stream and checks that every part of it a body would bump into lies inside
 * a shape, that no shape reaches more than 15 cm past the model, and that
 * each shape's `top` is the model's highest point over it.
 *
 * A shape blocks walking wherever it stands; it stops a bullet or a spit only
 * if the projectile passes it lower than `top`. Pure data: no three.js here.
 */
import { hash2, Rng } from '../core/rng';
import type { PropType } from './city-layout';

/** Parts of a model lower than this (m) are stepped over: debris, twigs, curb-high junk. */
export const STEP_OVER = 0.2;

export interface BoxShape {
  readonly kind: 'box';
  /** Centre in model space. */
  readonly ox: number;
  readonly oz: number;
  /** Half extents along model X and Z. */
  readonly hx: number;
  readonly hz: number;
  /** Height of the model's highest point over this box (m). */
  readonly top: number;
}

export interface CircleShape {
  readonly kind: 'circle';
  readonly ox: number;
  readonly oz: number;
  readonly r: number;
  readonly top: number;
}

export type PropShape = BoxShape | CircleShape;

/**
 * Prop types in the order the art seeds its templates with (the renderer's
 * PROP_TYPES must list them the same way; a test checks it).
 */
export const PROP_TYPE_ORDER: readonly PropType[] = [
  'car',
  'carBurnt',
  'van',
  'barrier',
  'cone',
  'streetlight',
  'trafficLight',
  'bench',
  'tree',
  'deadTree',
  'bush',
  'fountain',
  'planter',
  'trashBags',
  'dumpster',
  'fireBarrel',
  'debris',
  'rubblePile',
  'wallRuin',
  'booth',
  'hydrant',
  'manhole',
  'crosswalk',
  'crack',
  'puddle',
  'parkingLine',
];

/**
 * Types whose placement `scale` is a real size (wall length, rubble side): the
 * art builds them in steps of this many metres and caches one model per step.
 */
export const PROP_SIZE_STEP: Partial<Record<PropType, number>> = { wallRuin: 0.25, rubblePile: 0.2 };

/** Template key of a placement size: 0 for uniformly scaled types. */
export function sizeKeyOf(type: PropType, size: number): number {
  const step = PROP_SIZE_STEP[type];
  return step ? Math.max(1, Math.round(size / step)) : 0;
}

/** The size the art actually builds a placement at. */
export function builtSize(type: PropType, size: number): number {
  const step = PROP_SIZE_STEP[type];
  return step ? sizeKeyOf(type, size) * step : size;
}

/** The random stream one model template is built from; the art and the shapes share it. */
export function templateRng(type: PropType, variant: number, sizeKey: number): Rng {
  return new Rng(hash2(PROP_TYPE_ORDER.indexOf(type), variant * 131 + sizeKey, 0x9a11));
}

/**
 * Broken top edge of a ruined wall `len` metres long, as [x, height] points
 * from -len/2 to +len/2. The art draws the wall from it; the shapes cut the
 * wall into one box per step so each part is as tall as it looks.
 * Consumes the first draws of the wall's template stream.
 */
export function wallRuinTop(rng: Rng, len: number): { peak: number; top: [number, number][] } {
  const top: [number, number][] = [];
  const steps = Math.max(4, Math.round(len / 0.7));
  const peak = rng.range(0.3, 0.7);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = -len / 2 + t * len;
    const shape = 1 - Math.abs(t - peak) * 1.4;
    let h = 0.9 + Math.max(0, shape) * rng.range(2.0, 2.6) + rng.range(-0.25, 0.25);
    if (rng.chance(0.18)) h *= 0.6;
    top.push([x, Math.max(0.55, Math.min(3.4, h))]);
  }
  return { peak, top };
}

export interface BagSpot {
  readonly x: number;
  readonly z: number;
  /** Ellipsoid radii: across and up. */
  readonly rx: number;
  readonly ry: number;
  /** Height of the bag's centre. */
  readonly y: number;
}

/** Where the bags of a trash pile lie (the first bags sit on the ground, the rest on top). */
export function trashBagSpots(rng: Rng, variant: number): BagSpot[] {
  const n = [3, 5, 6][variant] ?? 4;
  const out: BagSpot[] = [];
  for (let i = 0; i < n; i++) {
    const rx = rng.range(0.24, 0.34);
    const ry = rng.range(0.2, 0.28);
    const x = rng.range(-0.5, 0.5);
    const z = rng.range(-0.3, 0.3);
    out.push({ x, z, rx, ry, y: i >= 4 ? 0.38 : ry * 0.9 });
  }
  return out;
}

export interface RubbleRock {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Across; the rock is 0.7 of this tall. */
  readonly r: number;
}

export interface RubbleLayout {
  /** The mound's foot on the ground and the cap points above it (the mound is their hull). */
  readonly ring: readonly [number, number][];
  readonly cap: readonly [number, number, number][];
  readonly rocks: readonly RubbleRock[];
  /** Bent rebar: direction and height of each bar's tip. */
  readonly rebar: readonly { readonly a: number; readonly h: number }[];
  /**
   * The circle the pile blocks: the mound where it stands STEP_OVER tall. The
   * art keeps every loose piece (rocks, slab, rebar) inside it.
   */
  readonly cx: number;
  readonly cz: number;
  readonly r: number;
  /** Highest point of the mound and its rocks (rebar is thin wire: shots slip past it). */
  readonly top: number;
}

/** How far the rubble outline's farthest bump may reach past the pile's circle (m). */
const MOUND_SLACK = 0.02;

/** Rubble pile `side` metres across. Consumes the first draws of the pile's template stream. */
export function rubbleLayout(rng: Rng, side: number, variant: number): RubbleLayout {
  const s = side;
  const ring: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng.range(-0.07, 0.07);
    const r = s * rng.range(0.435, 0.445);
    ring.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const cap: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = s * rng.range(0.05, 0.22);
    cap.push([Math.cos(a) * r, s * rng.range(0.18, 0.34), Math.sin(a) * r]);
  }
  const rocks: RubbleRock[] = [];
  for (let i = rng.int(4, 7); i > 0; i--) {
    const a = rng.range(0, Math.PI * 2);
    const d = s * rng.range(0.1, 0.36);
    rocks.push({ x: Math.cos(a) * d, y: s * rng.range(0.05, 0.22), z: Math.sin(a) * d, r: s * rng.range(0.06, 0.11) });
  }
  const rebar: { a: number; h: number }[] = [];
  for (let i = 0; i < (variant === 2 ? 3 : 1); i++) rebar.push({ a: rng.range(0, 6.28), h: s * rng.range(0.3, 0.5) });

  // The mound's outline at STEP_OVER: where each ring-to-cap edge crosses that height.
  const cut: [number, number][] = [];
  for (const [rx, rz] of ring) {
    for (const [px, py, pz] of cap) {
      if (py <= STEP_OVER) continue;
      const t = STEP_OVER / py;
      cut.push([rx + (px - rx) * t, rz + (pz - rz) * t]);
    }
  }
  // Smallest circle around that outline (Badoiu-Clarkson: step towards the farthest point).
  let cx = 0;
  let cz = 0;
  for (const [x, z] of cut) {
    cx += x / Math.max(1, cut.length);
    cz += z / Math.max(1, cut.length);
  }
  for (let i = 1; i <= 200; i++) {
    let far = cut[0];
    let best = -1;
    for (const p of cut) {
      const d = Math.hypot(p[0] - cx, p[1] - cz);
      if (d > best) {
        best = d;
        far = p;
      }
    }
    if (!far) break;
    cx += (far[0] - cx) / (i + 1);
    cz += (far[1] - cz) / (i + 1);
  }
  let r = 0;
  for (const [x, z] of cut) r = Math.max(r, Math.hypot(x - cx, z - cz));
  // A circle cannot follow every bump of the outline: let the farthest bump stick out this much.
  r = Math.max(0, r - MOUND_SLACK);
  let top = 0;
  for (const p of cap) top = Math.max(top, p[1]);
  for (const k of rocks) top = Math.max(top, k.y + k.r * 0.7);
  return { ring, cap, rocks, rebar, cx, cz, r, top };
}

function rect(x0: number, x1: number, z0: number, z1: number, top: number): BoxShape {
  return { kind: 'box', ox: (x0 + x1) / 2, oz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, top };
}

function circle(ox: number, oz: number, r: number, top: number): CircleShape {
  return { kind: 'circle', ox, oz, r, top };
}

/** A car or van cut into rear, cabin and front so bullets fly over the bonnet and hit the glass. */
function vehicle(hx: number, z: [number, number, number, number], tops: [number, number, number]): PropShape[] {
  return [rect(-hx, hx, z[0], z[1], tops[0]), rect(-hx, hx, z[1], z[2], tops[1]), rect(-hx, hx, z[2], z[3], tops[2])];
}

/** Shapes per variant, at scale 1. Size-kind types are built by function below. */
const FIXED: Partial<Record<PropType, readonly (readonly PropShape[])[]>> = {
  car: [0, 1, 2, 3, 4, 5].map((v) =>
    v % 2 === 0
      ? vehicle(0.91, [-2.16, -1.0, 0.6, 2.16], [1.25, 1.42, 1.25])
      : vehicle(0.91, [-1.96, -1.6, 0.6, 2.16], [1.25, 1.44, 1.25]),
  ),
  carBurnt: [vehicle(0.89, [-2.16, -1.0, 0.6, 2.16], [1.15, 1.27, 1.15])],
  van: [0, 1, 2, 3, 4, 5].map((v) => vehicle(0.96, [-2.41, 1.2, 1.75, 2.41], [v === 3 ? 2.15 : 2.06, 1.95, 1.22])),
  barrier: [[rect(-0.31, 0.31, -1.0, 1.0, 0.91)]],
  streetlight: [[circle(0, 0, 0.15, 5.85)], [circle(0, 0, 0.09, 6.06)], [circle(0, 0, 0.12, 4.62)]],
  trafficLight: [[circle(0, 0, 0.07, 3.08)], [circle(0, 0, 0.1, 4.68)]],
  bench: [[rect(-0.89, 0.89, -0.36, 0.29, 0.82)]],
  tree: [[circle(0, 0, 0.18, 4.59)], [circle(0, 0, 0.14, 5.04)], [circle(0, 0, 0.2, 4.85)]],
  deadTree: [
    [circle(0, 0, 0.18, 3.48)],
    [circle(0, 0, 0.24, 1.57), rect(0.33, 0.67, 0.28, 2.84, 0.34)],
    [rect(-0.09, 0.43, -0.15, 0.25, 3.6)],
  ],
  fountain: [[circle(0, 0, 3.05, 2.35)], [circle(0, 0, 3.05, 2.13), rect(0.2, 1.41, 2.75, 3.26, 1.3)]],
  planter: [[rect(-0.85, 0.85, -0.85, 0.85, 1.06)], [rect(-0.85, 0.85, -0.85, 0.85, 1.15)]],
  dumpster: [
    [rect(-0.87, 0.87, -0.52, 0.52, 1.27)],
    [rect(-0.87, 0.87, -0.44, 0.52, 1.41), rect(-0.87, 0, -0.52, -0.44, 1.22), rect(0, 0.88, -0.56, -0.44, 2.28)],
  ],
  fireBarrel: [[circle(0, 0, 0.3, 0.9)]],
  booth: [[rect(-0.87, 0.87, -0.87, 0.87, 2.72)]],
  hydrant: [[circle(0, 0.05, 0.22, 0.81)]],
};

/** A trash bag's circle reaches past its radius by the art's jitter; its knot sticks up above it (m). */
const BAG = { pad: 0.03, knot: 0.02 } as const;
/** Half thickness of a ruined wall where a body meets it (m). */
const WALL_HALF = 0.25;

const NONE: readonly PropShape[] = [];

const sizedCache = new Map<string, readonly PropShape[]>();

function sized(type: PropType, variant: number, size: number): readonly PropShape[] {
  const key = sizeKeyOf(type, size);
  const id = `${type}:${variant}:${key}`;
  let shapes = sizedCache.get(id);
  if (shapes) return shapes;
  const s = builtSize(type, size);
  if (type === 'rubblePile') {
    const pile = rubbleLayout(templateRng(type, variant, key), s, variant);
    shapes = pile.r > 0 ? [circle(pile.cx, pile.cz, pile.r, pile.top)] : NONE;
  } else {
    const { top } = wallRuinTop(templateRng(type, variant, key), s);
    const out: PropShape[] = [];
    for (let i = 0; i < top.length - 1; i++) {
      const [ax, ah] = top[i] as [number, number];
      const [bx, bh] = top[i + 1] as [number, number];
      out.push(rect(ax, bx, -WALL_HALF, WALL_HALF, Math.max(ah, bh)));
    }
    shapes = out;
  }
  sizedCache.set(id, shapes);
  return shapes;
}

const bagCache = new Map<number, readonly PropShape[]>();

/** One circle per trash bag, as tall as the bag and its knot. */
function bags(variant: number): readonly PropShape[] {
  const v = ((Math.floor(variant) % 3) + 3) % 3;
  let shapes = bagCache.get(v);
  if (!shapes) {
    shapes = trashBagSpots(templateRng('trashBags', v, 0), v).map((b) => circle(b.x, b.z, b.rx + BAG.pad, b.y + b.ry + BAG.knot));
    bagCache.set(v, shapes);
  }
  return shapes;
}

function scaled(shapes: readonly PropShape[], k: number): readonly PropShape[] {
  if (k === 1) return shapes;
  return shapes.map((s) =>
    s.kind === 'box'
      ? { ...s, ox: s.ox * k, oz: s.oz * k, hx: s.hx * k, hz: s.hz * k, top: s.top * k }
      : { ...s, ox: s.ox * k, oz: s.oz * k, r: s.r * k, top: s.top * k },
  );
}

/**
 * Collision shapes of one placed prop, in its model space. `scale` is the
 * placement's scale: a uniform factor, or the real size for walls and rubble.
 * An empty list means bodies, bullets and spit pass through it.
 */
export function propShapes(type: PropType, variant: number, scale: number): readonly PropShape[] {
  if (type === 'wallRuin' || type === 'rubblePile') return sized(type, variant, scale);
  if (type === 'trashBags') return scaled(bags(variant), scale);
  const table = FIXED[type];
  if (!table) return NONE;
  const v = ((Math.floor(variant) % table.length) + table.length) % table.length;
  return scaled(table[v] as readonly PropShape[], scale);
}
