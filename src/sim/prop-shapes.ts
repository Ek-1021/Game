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
import heaps from './heaps.json';
import ruins from './ruins.json';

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
  'apc',
  'patrol',
  'armyTruck',
  'hedgehog',
  'dragonTooth',
  'blastWall',
  'gabion',
  'sandbags',
  'razorWire',
  'boomGate',
  'crowdFence',
  'tent',
  'canopy',
  'cot',
  'campTable',
  'armyCrates',
  'generator',
  'lightTower',
  'watchtower',
  'armySign',
  'toilet',
  'luggage',
  'tank',
  'helicopter',
  'container',
  'windsock',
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

type RuinName = keyof typeof ruins.segments;

/** One modelled piece of a ruined wall (`ruin_<name>` of the kit), standing at `x` along it. */
export interface RuinSegment {
  readonly name: RuinName;
  readonly x: number;
  /** Turned end for end: its high side is the left one. */
  readonly flip: boolean;
  /** Stretch along the wall. */
  readonly scale: number;
}

/**
 * A broken wall `len` metres long along X, from -len/2 to +len/2: pieces that
 * climb to where it still stands and down again, each meeting the next at the
 * same height. Consumes the first draws of the wall's template stream.
 */
export function ruinedWall(rng: Rng, len: number): RuinSegment[] {
  const n = Math.max(3, Math.round(len / ruins.length));
  const step = len / n;
  const peak = Math.min(n - 1, Math.floor(rng.range(0.25, 0.75) * n));
  // The level at every joint: high on both sides of the peak, falling away from it.
  const levels: number[] = [];
  for (let i = 0; i <= n; i++) levels.push(i === peak || i === peak + 1 ? 2 : 0);
  for (let i = peak - 1; i >= 0; i--) levels[i] = Math.max(0, levels[i + 1]! - (rng.chance(0.7) ? 1 : 0));
  for (let i = peak + 2; i <= n; i++) levels[i] = Math.max(0, levels[i - 1]! - (rng.chance(0.7) ? 1 : 0));
  const names = Object.keys(ruins.segments) as RuinName[];
  return levels.slice(0, n).map((a, i) => {
    const b = levels[i + 1]!;
    const fits = names.filter((k) => ruins.segments[k].from === Math.min(a, b) && ruins.segments[k].to === Math.max(a, b));
    return { name: rng.pick(fits), x: -len / 2 + (i + 0.5) * step, flip: a > b || (a === b && rng.chance(0.5)), scale: step / ruins.length };
  });
}

/** The columns of a segment are blocked in these groups, each as tall as its tallest. */
const RUIN_BOXES = [
  [0, 3],
  [3, 5],
] as const;
/** A course may be missing from a step, or a loose brick lie on it (m). */
const RUIN_LOOSE = 0.05;

function ruinBoxes(g: RuinSegment): PropShape[] {
  const { courses } = ruins.segments[g.name];
  const width = (ruins.length / courses.length) * g.scale * (g.flip ? -1 : 1);
  return RUIN_BOXES.map(([a, b]) => {
    const x0 = g.x + (a - courses.length / 2) * width;
    const x1 = g.x + (b - courses.length / 2) * width;
    const top = Math.max(...courses.slice(a, b)) * ruins.course + RUIN_LOOSE;
    return rect(Math.min(x0, x1), Math.max(x0, x1), -ruins.half, ruins.half, top);
  });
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

/** The modelled heap (`pile_<name><variant + 1>` of the kit) that makes a rubble pile `side` metres across. */
function heapFor(side: number) {
  return heaps.heaps.find((h) => side <= Math.max(...h.sides) + 1e-6) ?? heaps.heaps[heaps.heaps.length - 1]!;
}
/** A pile's foot reaches this share of its square's side from the middle (PILE_FOOT of scripts/city/props.py). */
const PILE_FOOT = 0.44;

/** The heap that makes a rubble pile `side` metres across, and how much it is scaled. */
export function heapOf(side: number): { name: string; scale: number } {
  const h = heapFor(side);
  return { name: h.name, scale: (side * PILE_FOOT) / h.foot };
}

/** The circle a pile blocks: itself, where it stands STEP_OVER tall. */
function pileShape(side: number, variant: number): PropShape {
  const h = heapFor(side);
  let at = 0;
  for (let i = 1; i < h.sides.length; i++) if (Math.abs(h.sides[i]! - side) < Math.abs(h.sides[at]! - side)) at = i;
  return circle(0, 0, h.radius[variant]![at]!, h.top[variant]![at]!);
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
  carBurnt: [vehicle(0.89, [-2.16, -1.0, 0.6, 2.16], [1.06, 1.29, 1.06])],
  van: [0, 1, 2, 3, 4, 5].map(() => vehicle(0.96, [-2.41, 1.2, 1.75, 2.41], [2.06, 1.95, 1.22])),
  barrier: [[rect(-0.31, 0.31, -1.0, 1.0, 0.86)]],
  streetlight: [[circle(0, 0, 0.1, 5.7)], [circle(0, 0, 0.1, 6.0)], [circle(0, 0, 0.14, 4.66)]],
  trafficLight: [[circle(0, 0, 0.07, 3.1)], [circle(0, 0, 0.1, 4.64)]],
  bench: [[rect(-0.89, 0.89, -0.36, 0.29, 0.84)]],
  // (the crowns give way: only the wood stands)
  tree: [[circle(0, 0, 0.16, 3.6)], [circle(0, 0, 0.14, 4)], [circle(0, 0, 0.19, 4)]],
  deadTree: [
    [circle(0, 0, 0.16, 2.25)],
    [circle(0.02, 0, 0.2, 1.57), rect(0.33, 0.68, 0.32, 2.72, 0.34)],
    [rect(-0.13, 0.29, -0.15, 0.18, 1.6)],
  ],
  fountain: [[circle(0, 0, 3.05, 2.35)], [circle(0, 0, 3.05, 2.2)]],
  planter: [[rect(-0.85, 0.85, -0.85, 0.85, 0.6)], [rect(-0.85, 0.85, -0.85, 0.85, 0.6)]],
  dumpster: [
    [rect(-0.87, 0.87, -0.52, 0.52, 1.27)],
    [rect(-0.87, 0.87, -0.44, 0.52, 1.33), rect(-0.87, 0, -0.52, -0.44, 1.22), rect(0, 0.88, -0.56, -0.44, 2.15)],
  ],
  fireBarrel: [[circle(0, 0, 0.3, 0.9)]],
  booth: [[rect(-0.87, 0.87, -0.87, 0.87, 2.72)]],
  hydrant: [[circle(0, 0.05, 0.2, 0.78)]],

  // ── the army's (scripts/city/army.py) ──
  apc: [[rect(-1.37, 1.37, -3.93, 2.65, 2.88), rect(-1.37, 1.37, 2.65, 3.3, 1.95), rect(-1.25, 1.25, 3.3, 3.62, 1.75)]],
  patrol: [[rect(-1.22, 1.22, -2.62, 1.52, 2.85), rect(-1.22, 1.22, 1.52, 2.55, 1.6), rect(-1.09, 1.09, 2.55, 2.75, 1.5), rect(-1.03, 1.03, 2.75, 3, 1.5), rect(1.22, 1.5, 0.72, 0.95, 2.05), rect(1.45, 1.7, 0.6, 0.8, 2.05), rect(1.65, 1.9, 0.5, 0.7, 2.05)]],
  armyTruck: [[rect(-1.27, 1.27, -3.7, 1.66, 3), rect(-0.45, 0.4, 1.66, 1.85, 0.95), rect(-1.27, 1.27, 1.85, 3.76, 2.75)]],
  hedgehog: [[circle(-0.1, 0.03, 0.85, 1.27)], [circle(0.1, 0, 0.83, 1.27)]],
  dragonTooth: [[rect(-0.44, 0.44, -0.44, 0.44, 1)], [rect(-0.44, 0.44, -0.44, 0.44, 0.96)]],
  blastWall: [[rect(-0.75, 0.75, -0.39, 0.39, 2.42)]],
  gabion: [[rect(-1.6, 1.6, -0.56, 0.56, 1.46)], [rect(-1.6, 1.6, -0.56, 0.62, 1.46)]],
  sandbags: [[rect(-1.12, 1.12, -0.32, 0.35, 0.87)], [rect(-1.64, -1.1, 0.02, 0.45, 0.8), rect(-1.38, -1, -0.17, 0.02, 0.72), rect(-1.43, -0.7, 0.3, 0.74, 0.88), rect(-1.15, -0.95, 0, 0.3, 0.8), rect(-1.15, 1.12, 0.52, 0.92, 1.1), rect(-0.95, 0.9, 0.92, 1.08, 1.1), rect(-0.62, 0.67, 1.05, 1.25, 1.1), rect(0.67, 1.38, 0.32, 0.82, 0.88), rect(0.98, 1.3, -0.12, 0.3, 0.8), rect(1.2, 1.55, 0.1, 0.45, 0.8), rect(0.32, 0.74, -0.11, 0.15, 0.25), rect(-0.12, 0.12, 0.4, 0.55, 1.1)]],
  razorWire: [[rect(-1.53, 1.53, -0.44, 0.45, 1.05)]],
  boomGate: [[rect(-0.2, 0.14, -0.16, 0.12, 1.08), rect(-0.39, 0.14, 0.05, 0.28, 1.35)]],
  crowdFence: [[rect(-1.15, 1.15, -0.05, 0.05, 1.12)], [rect(-1.15, 1.15, -0.05, 0.1, 1.12)]],
  tent: [[rect(-2.76, 2.76, -3.65, 3.65, 3.12)], [rect(-2.76, 2.76, -3.65, 3.65, 3.12)], [rect(-2.76, 2.76, -3.65, 3.65, 3.12), circle(-1.25, 3.95, 0.06, 2), circle(1.25, 3.95, 0.06, 2)]],
  canopy: [0, 1].map(() => [-1.98, 1.98].flatMap((x) => [-1.98, 1.98].map((z) => circle(x, z, 0.06, 2.3)))),
  cot: [[rect(-0.98, 0.98, -0.36, 0.36, 0.5)], [rect(-0.98, 0.98, -0.45, 0.36, 0.5)], [rect(-0.98, 0.98, -0.42, 0.42, 0.58)]],
  campTable: [[rect(-0.76, 0.76, -0.36, 0.36, 1.05), circle(-0.28, 0.72, 0.19, 0.47)], [rect(-0.76, 0.76, 0.03, 0.25, 0.72), rect(-0.68, -0.56, -0.5, 0.03, 0.5), rect(0.5, 0.64, -0.5, 0.03, 0.5)]],
  armyCrates: [[rect(-0.6, 0.6, -0.72, 0.72, 1.08)], [rect(-0.76, 0.76, -0.68, 0.42, 1.05), rect(-0.76, 0.5, 0.42, 0.68, 1)], [rect(-0.63, 0.2, -0.33, 0.16, 0.5), rect(0.2, 0.8, -0.38, 0.17, 0.89), rect(-0.63, -0.26, 0.16, 0.34, 0.5)]],
  generator: [[rect(-0.44, 0.44, -0.93, 0.93, 1.45), rect(0.4, 0.54, 0.45, 0.65, 0.3)]],
  lightTower: [[rect(-1.07, 1.07, -1.16, -0.97, 5.72), rect(-0.74, 0.74, -0.97, -0.62, 5.88), rect(-0.92, 0.85, -0.46, 0.44, 1.32), rect(-0.5, 0.45, -0.62, 0.98, 1.32), rect(-1.07, 1.07, 0.98, 1.16, 0.5), rect(-0.12, 0.12, 1.16, 1.75, 0.5)]],
  watchtower: [[rect(-1.16, 1.16, -1.16, 1.16, 4.7), rect(-0.3, 0.3, -1.52, -1.16, 4.7)]],
  armySign: [0, 1, 2, 3].map(() => [rect(-0.72, 0.72, -0.17, 0.17, 1.81)]),
  toilet: [[rect(-0.53, 0.53, -0.53, 0.53, 2.42)]],
  tank: [0, 1].map(() => [rect(-1.8, 1.79, -3.48, 2.1, 2.7), rect(-1.36, 1.36, -3.69, -3.48, 1.36), rect(-1.8, 1.79, 2.1, 3.46, 2.04), rect(-0.67, -0.55, 3.46, 3.6, 0.86), rect(0.55, 0.67, 3.46, 3.6, 0.86)]),
  // (its tail is over one's head for the last bit, but nobody walks through it)
  helicopter: [[rect(-1.1, 1.1, -2.62, 3, 3.75), rect(-1.03, 1.03, 3, 4.05, 2.27), rect(-0.89, 0.89, 4.05, 4.6, 1.6), rect(-0.72, 0.72, 4.6, 4.9, 1.44), rect(-0.5, 0.5, 4.9, 5.1, 1.29), rect(1.1, 1.53, 1.92, 2.65, 3.51), rect(-1.53, -1.1, 1.92, 2.65, 1.37), rect(1.1, 1.24, -0.75, 0.75, 3.54), rect(-1.24, -1.1, -0.75, 0.75, 0.52), rect(-0.84, 0.84, -3.5, -2.62, 2.6), rect(-0.56, 0.56, -4.6, -3.5, 2.36), rect(-0.42, 0.42, -6.2, -4.6, 2.28), rect(-0.31, 0.31, -7.75, -6.2, 3.7)]],
  container: [0, 1].map(() => [rect(-3.06, 3.06, -1.3, 1.28, 3.7), rect(-2.61, -2.49, -1.41, -1.3, 4.9), rect(0.6, 2.87, 1.28, 1.67, 0.32), rect(-1.92, -0.78, 1.28, 1.76, 2.6)]),
  windsock: [[circle(0, 0, 0.06, 4.33)]],
  luggage: [[rect(-0.66, 0, -0.1, 0.25, 0.5), rect(0, 0.62, -0.22, 0.2, 0.67), rect(-0.2, 0.3, 0.2, 0.57, 0.35)], [rect(-0.38, 0.38, -0.24, 0.31, 0.47), rect(-0.02, 0.24, -0.32, -0.24, 0.47), rect(-0.74, -0.2, 0.17, 0.49, 0.35), rect(0.43, 1.02, -0.02, 0.4, 0.28), rect(0.42, 0.88, 0.4, 0.64, 0.28)], [rect(-0.52, 0.27, -0.48, -0.18, 0.5), rect(-0.34, 0.27, -0.18, 0.18, 0.35), rect(-0.6, -0.33, 0.35, 0.5, 0.35)]],
};

/** A trash bag's circle reaches past its radius by the art's jitter; its knot sticks up above it (m). */
const BAG = { pad: 0.03, knot: 0.06 } as const;

const NONE: readonly PropShape[] = [];

const sizedCache = new Map<string, readonly PropShape[]>();

function sized(type: PropType, variant: number, size: number): readonly PropShape[] {
  const key = sizeKeyOf(type, size);
  const id = `${type}:${variant}:${key}`;
  let shapes = sizedCache.get(id);
  if (shapes) return shapes;
  const s = builtSize(type, size);
  shapes = type === 'rubblePile' ? [pileShape(s, variant)] : ruinedWall(templateRng(type, variant, key), s).flatMap(ruinBoxes);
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
