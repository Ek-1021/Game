/**
 * Special places: corners of the city laid out by hand, where everything else comes from chance. The first are the army's,
 * from the days it still tried to hold the city: checkpoints across a road, and a camp that takes up four blocks and the streets
 * between them.
 *
 * Every run has them, but in other parts of the city: where they stand is worked out from the seed alone,
 * so each chunk knows for itself what belongs on it. Pure data; city-layout.ts puts it down.
 */
import { MAP, type LootKind } from '../config/balance';
import { hash2, Rng } from '../core/rng';
import type { PropType } from './city-layout';

/** A thing of a place: what, where (two axes, m), which way it faces (radians, as PropPlacement.rot), which variant. */
export type Item = readonly [type: PropType, a: number, b: number, yaw?: number, variant?: number];

/** Side of a chunk (m), as city-layout.ts has it, which reads this file. */
const CHUNK_SIZE = 40;

/** Its light falls this far in front of a light tower's middle (m). */
export const FLOOD = { reach: 1.1 } as const;

const Q = Math.PI / 2;
const H = Math.PI;

/**
 * Checkpoints, along the road (0 … 40 m, the block's stretch is 6 … 34) and across it (−4 … 4). Traffic comes from the low
 * end: a sign, tank traps, two rows of concrete that make it wind through at walking pace, then the gate and the gun that watches
 * it. Whoever is on foot always finds two metres and more to get through. Nothing may lie across the middle line:
 * each half of the road belongs to another chunk.
 */
export const CHECKPOINTS = {
  gate: [
    ['armySign', 7, -3.15, -Q, 0],
    ['armySign', 7.3, 3.15, -Q, 3],
    ['hedgehog', 9.3, -3.1, 0.2, 0],
    ['hedgehog', 9.6, -1.35, 1.4, 1],
    ['hedgehog', 9.4, 3.05, 2.2, 1],
    ['cone', 11.3, 0.7],
    ['cone', 12.5, 0.45, 1, 1],
    ['barrier', 12.2, -2.97, 0.03],
    ['barrier', 12.35, -1.02, -0.04],
    ['luggage', 13.9, 3.1, 0.5, 1],
    ['luggage', 15.6, -3.2, 2, 2],
    ['cone', 16.6, -0.7, 2],
    ['cone', 17.9, -0.5],
    ['barrier', 17.5, 1.02, 0.03],
    ['barrier', 17.65, 2.98, -0.04],
    ['razorWire', 18.7, 2.2, Q],
    ['sandbags', 21.8, 2.36, -Q, 1],
    ['boomGate', 22.2, -2.25, -Q],
    ['booth', 23.7, -3.05, -Q],
    ['armyCrates', 26, -3.2, 0.06, 0],
    ['campTable', 27.8, -3.3, 0.05, 0],
    ['fireBarrel', 29.4, -3.4],
    ['apc', 28.3, 2.52, -Q, 0],
    ['lightTower', 32.2, -2.9, -Q],
  ],
  barricade: [
    ['armySign', 7, -3.1, -Q, 3],
    ['armySign', 7.2, 3.15, -Q, 0],
    ['dragonTooth', 9, -3.4, 0.05, 0],
    ['dragonTooth', 9.1, -2.05, -0.06, 0],
    ['dragonTooth', 9, -0.7, 0.1, 1],
    ['dragonTooth', 9.1, 2.6, 0.04, 0],
    ['luggage', 11.4, 3.1, 1.2, 0],
    ['gabion', 13, -2.35, Q, 0],
    ['razorWire', 14.3, -2.3, Q],
    ['cone', 11.6, 0.4],
    ['cone', 16.4, 1.1, 1, 1],
    ['gabion', 17.7, 2.35, Q, 1],
    ['sandbags', 19.1, 2.6, -Q, 0],
    ['patrol', 25.8, -2.66, -Q, 1],
    ['fireBarrel', 29.9, -3.4],
    ['armyCrates', 31.2, -3.1, Q, 2],
    ['armyTruck', 32.5, 2.6, -Q, 0],
    ['lightTower', 33.1, -2.9, -Q],
  ],
} as const satisfies Record<string, readonly Item[]>;
export type CheckpointDesign = keyof typeof CHECKPOINTS;

/** A row of the same thing along one of the axes, at `where` on the other. */
const row = (type: PropType, at: readonly number[], along: 'u' | 'v', where: number, variants: readonly number[] = [0]): Item[] =>
  at.map((k, i) => (along === 'u' ? [type, k, where, 0, variants[i % variants.length]!] : [type, where, k, Q, variants[i % variants.length]!]));

/** `n` places from `from` on, `step` apart, without those of `gone`. */
const every = (from: number, step: number, n: number, gone: readonly number[] = []): number[] =>
  Array.from({ length: n }, (_, i) => from + i * step).filter((_, i) => !gone.includes(i));

/** Where a camp's landing pad is painted on its ground, from the camp's middle (m). */
export const HELIPAD = { u: 19.6, v: 19.4, r: 8 } as const;

/** The army closed four blocks and the streets between them: from the middle of the crossing its wall is this far (m). */
const WALL = 33;

/**
 * The camp, seen from the middle of the crossing it was built around: u to the right, v towards the camera, 40 m each way. Its wall runs
 * all round it, with a gate where each of the four streets went out and a breach in each side; within it the streets are the
 * soldiers' own. Four quarters: headquarters and quarters (far left), vehicles (far right), the hospital and the
 * queue of the last people (near left), the helicopter (near right). Nothing may lie across an axis: each quarter is
 * another chunk.
 */
export const CAMP: readonly Item[] = [
  // The wall: gabions far and near, concrete on the sides. A slumped one stands beside each breach.
  ...row('gabion', every(6.4, 3.3, 8).map((k) => -k), 'u', -WALL, [0, 0, 1, 0, 0]),
  ...row('gabion', every(6.4, 3.3, 8, [4]), 'u', -WALL, [0, 0, 0, 1, 1, 0]),
  ...row('gabion', every(6.4, 3.3, 8, [5]).map((k) => -k), 'u', WALL, [0, 1, 0, 0, 1, 0]),
  ...row('gabion', every(6.4, 3.3, 8), 'u', WALL, [0, 0, 1, 0]),
  ...row('blastWall', every(6.2, 1.56, 17), 'v', -WALL),
  ...row('blastWall', every(6.2, 1.56, 17, [7, 8, 9]).map((k) => -k), 'v', -WALL),
  ...row('blastWall', every(6.2, 1.56, 17, [4, 5, 6]), 'v', WALL),
  ...row('blastWall', every(6.2, 1.56, 17).map((k) => -k), 'v', WALL),
  // The breaches: wire that was thrown across them, and trampled at one end.
  ['razorWire', 22.3, -34.8, 0.12],
  ['razorWire', -25.7, 34.8, -0.1],
  ['hedgehog', -34.9, -21.4, 0.5, 0],
  ['hedgehog', 34.9, 17.6, 1.3, 1],

  // The gates. Far: the tank that was to hold it.
  ['tank', -2.05, -27.2, H, 0],
  ['boomGate', 3.4, -32.6, 0],
  ['hedgehog', 1.9, -34.9, 0.4, 0],
  ['hedgehog', -4.7, -34.9, 1.8, 1],
  ['armySign', 5.2, -29.6, H, 3],
  // Near, where people came in: this one faces the camera.
  ['armySign', -5.1, 34.9, 0, 1],
  ['armySign', 5.1, 34.9, 0, 0],
  ['boomGate', 3.5, 32.4, H],
  ['sandbags', 5.2, 29.2, 0, 1],
  ['hedgehog', 2.4, 34.9, 1.1, 0],
  ['booth', 5, 26.6, 0],
  // Left and right.
  ['boomGate', -32.6, -3.5, Q],
  ['sandbags', -29.5, -5, -Q, 0],
  ['hedgehog', -34.9, 2.6, 0.9, 1],
  ['armySign', -34.9, 5, -Q, 0],
  ['boomGate', 32.6, 3.5, -Q],
  ['sandbags', 29.5, 5, Q, 0],
  ['hedgehog', 34.9, -2.6, 0.2, 0],
  ['armySign', 34.9, -5, Q, 3],
  // The streets inside.
  ['apc', -21.5, 2.1, -Q, 0],
  ['patrol', 17.5, -2.1, Q, 0],
  ['armyTruck', 2.1, 12.8, H, 0],
  ['barrier', -5, -5.1, H / 4],
  ['barrier', 5, -5.1, -H / 4],
  ['barrier', -5, 5.1, -H / 4],
  ['barrier', 5, 5.1, H / 4],
  ['cone', 1.1, -1.2],
  ['cone', -1.3, 1.4, 1, 1],

  // Headquarters: two containers, a table under a net, and the tents of those who served here.
  ['tent', -28.4, -23.4, 0, 0],
  ['tent', -20.6, -23.4, 0, 1],
  ['tent', -12.8, -23.4, 0, 0],
  ['container', -13.6, -9.8, 0, 0],
  ['container', -21.6, -9.8, 0, 1],
  ['canopy', -28.6, -9.6, 0, 1],
  ['campTable', -28.6, -10, 0.06, 0],
  ['armyCrates', -29.7, -8.4, 0.04, 2],
  ['campTable', -8.6, -15.2, -0.3, 1],
  ['fireBarrel', -11, -16],
  ['armyCrates', -7.2, -26.6, 0.05, 1],
  ['armyCrates', -7.4, -24.6, -0.1, 0],
  ['generator', -17.6, -11, 0],
  ['toilet', -31.2, -16],
  ['toilet', -31.2, -14.7],
  ['lightTower', -7.6, -20.2, -H * 0.3],
  ['watchtower', -30.4, -30.4],

  // Vehicles in line, what they fired and burnt behind them.
  ['apc', 9.3, -23.6, 0, 0],
  ['apc', 14.1, -23.9, 0.03, 1],
  ['armyTruck', 18.8, -23.7, 0, 0],
  ['armyTruck', 23.2, -23.5, -0.04, 1],
  ['patrol', 27.5, -24.3, 0.05, 1],
  ['tank', 10, -11.6, 0.04, 1],
  ['canopy', 18.8, -11.4, 0, 1],
  ['armyCrates', 17.9, -11.7, 0, 0],
  ['armyCrates', 19.8, -11.2, 0.06, 1],
  ['armyCrates', 19.6, -12.7, Q, 2],
  ['patrol', 25, -11.4, 0.5, 0],
  ['generator', 30.6, -13.8, 0],
  ['fireBarrel', 14.9, -13.6],
  ['fireBarrel', 29.8, -8.6],
  ['lightTower', 30.4, -18.4, -H * 0.42],
  ['watchtower', 30.4, -30.4],

  // The hospital: two tents, the sick laid out before them, the queue and what had to stay behind.
  ['tent', -11.6, 11.2, Q, 2],
  ['tent', -22.4, 11.2, Q, 2],
  ['canopy', -11.4, 19.4, 0, 0],
  ['canopy', -16.6, 19.4, 0, 0],
  ['cot', -10.4, 19, Q, 1],
  ['cot', -12.3, 19, Q, 0],
  ['cot', -15.7, 19, Q, 2],
  ['cot', -17.6, 19, Q, 1],
  ['armySign', -8.4, 16.6, 0, 2],
  ['campTable', -14, 16.9, 0, 0],
  ['cot', -22, 17.6, 0.05, 2],
  ['cot', -22.1, 19, -0.04, 2],
  ['cot', -22, 20.4, 0.07, 2],
  ['cot', -25, 17.7, -0.06, 2],
  ['cot', -24.9, 19.1, 0.03, 2],
  ['generator', -29.6, 12.4, 0],
  ['toilet', -31.2, 16.2],
  ['toilet', -31.2, 17.5],
  ['toilet', -31.2, 18.8],
  ...row('crowdFence', [18.2, 20.6, 23, 25.4, 27.8], 'v', -5.2, [0, 1, 0, 0]),
  ...row('crowdFence', [20.6, 23, 27.8], 'v', -1.9, [0, 0, 1]),
  ['luggage', -4.1, 27.4, 0.3, 0],
  ['luggage', -3, 24.6, 1.4, 1],
  ['luggage', -4.2, 21.4, 2.6, 2],
  ['luggage', -2.9, 17.2, 0.9, 1],
  ['luggage', -8.3, 27.8, 0.4, 2],
  ['luggage', -9.9, 27.2, 1.9, 0],
  ['luggage', -9.2, 25.7, 2.8, 1],
  ['fireBarrel', -13.6, 26.4],
  ['fireBarrel', -20.8, 24.6],
  ['lightTower', -17.4, 29, H * 0.86],
  ['watchtower', -30.4, 30.4],

  // The landing pad, and the helicopter that never took off again.
  ['helicopter', 20.6, 18.2, -0.62],
  ['windsock', 30.4, 7.6, -H * 0.6],
  ['cot', 14.1, 24.6, 0.9, 1],
  ['armyCrates', 9.2, 8.8, 0.05, 1],
  ['armyCrates', 11.2, 8.5, -0.06, 0],
  ['luggage', 11.4, 26.2, 0.7, 2],
  ['luggage', 9.4, 22.6, 2.2, 0],
  ['cone', 12.4, 14.4],
  ['cone', 27.5, 26.2, 1, 1],
  ['cone', 12.2, 24, 2],
  ['cone', 28.6, 16.2],
  ['lightTower', 8.6, 30, H * 0.8],
  ['lightTower', 30.6, 22, -Q],
  ['watchtower', 30.4, 30.4],
];

/**
 * The camp's own supply crates, on its plan (Eren: "İki tanesi level up, bir
 * tanesi heal olacak"): what is in each is known. One stands before the
 * headquarters, one beside the helicopter and the medicine before the
 * hospital's tents, so taking them all means crossing the camp.
 */
export const CAMP_CRATES: readonly { readonly kind: LootKind; readonly u: number; readonly v: number; readonly yaw: number }[] = [
  { kind: 'levelUp', u: -20.5, v: -15.5, yaw: 0.12 },
  { kind: 'levelUp', u: 13.6, v: 17.6, yaw: -0.5 },
  { kind: 'heal', u: -15, v: 23.8, yaw: Q - 0.1 },
];

/** The army's camp: four blocks around a crossing. */
export interface Camp {
  /** The far left of its blocks. */
  readonly cx: number;
  readonly cz: number;
  /** Quarters of a circle its plan is turned by. */
  readonly turn: number;
}

/** What of the camp lies on one chunk. */
export interface CampQuarter {
  readonly camp: Camp;
  /** The middle of the camp, on this chunk's own axes (m): one of its corners. */
  readonly x: number;
  readonly z: number;
}

/** Turns a place (or a direction) of the camp's plan the way the camp lies. */
export function turned({ turn }: Camp, u: number, v: number): [number, number] {
  const [c, s] = [Math.round(Math.cos((turn * Math.PI) / 2)), Math.round(Math.sin((turn * Math.PI) / 2))];
  return [u * c + v * s, v * c - u * s];
}

/** Where the wall is breached: the middle of each gap (u, v). The pavement outside is kept clear there. */
export const BREACHES: readonly (readonly [number, number])[] = [
  [19.6, -WALL],
  [-22.9, WALL],
  [-WALL, -18.7],
  [WALL, 14],
];

/** Is this place (from the camp's middle) in front of a breach? */
export function beforeBreach(camp: Camp, x: number, z: number): boolean {
  return BREACHES.some(([u, v]) => {
    const [bx, bz] = turned(camp, u, v);
    return Math.max(Math.abs(x - bx), Math.abs(z - bz)) < 4.2;
  });
}

/** A checkpoint on the road south (`alongX`) or east of the block (cx, cz). */
export interface Checkpoint {
  readonly cx: number;
  readonly cz: number;
  readonly alongX: boolean;
  readonly design: CheckpointDesign;
  /** Its traffic came from the other end. */
  readonly turned: boolean;
  /** Its light tower still burns. */
  readonly lit: boolean;
}

export interface Places {
  readonly camp: Camp;
  readonly checkpoints: readonly Checkpoint[];
}

/** Checkpoints in a city, beside its camp. */
export const CHECKPOINT_COUNT = 4;

const inCity = (c: number): boolean => Math.abs(c) <= MAP.chunkRadius;
/** The middle of a checkpoint, in blocks. */
const middle = (r: { cx: number; cz: number; alongX: boolean }): [number, number] => (r.alongX ? [r.cx, r.cz + 0.5] : [r.cx + 0.5, r.cz]);

/** The four streets that lead to the camp's gates, and whether traffic to it comes from the high end (`Checkpoint.turned`). */
const approaches = ({ cx, cz }: Camp): { cx: number; cz: number; alongX: boolean; turned: boolean }[] => [
  { cx, cz: cz - 1, alongX: false, turned: true },
  { cx, cz: cz + 2, alongX: false, turned: false },
  { cx: cx - 1, cz, alongX: true, turned: false },
  { cx: cx + 2, cz, alongX: true, turned: true },
];

function plan(seed: number): Places {
  const r = new Rng(hash2(0x5b, 0xa7, seed ^ 0x3c1f));
  const cells = Array.from({ length: MAP.chunkRadius * 2 + 1 }, (_, i) => i - MAP.chunkRadius);
  const blocks = cells.flatMap((cz) => cells.map((cx): [number, number] => [cx, cz]));
  // How many blocks the middle of the city is from the camp's nearest one: never on the camp, never beside it.
  const away = (c: number) => (c > 0 ? c : c < -1 ? -1 - c : 0);
  const [ax, az] = r.pick(blocks.filter(([x, z]) => Math.max(away(x), away(z)) === 2 && inCity(x + 1) && inCity(z + 1)));
  const camp: Camp = { cx: ax, cz: az, turn: r.int(0, 3) };

  const designs = Object.keys(CHECKPOINTS) as CheckpointDesign[];
  const checkpoints: Checkpoint[] = [];
  const add = (road: { cx: number; cz: number; alongX: boolean; turned?: boolean }) =>
    checkpoints.push({ cx: road.cx, cz: road.cz, alongX: road.alongX, design: designs[checkpoints.length % designs.length]!, turned: road.turned ?? r.chance(0.5), lit: checkpoints.length < 2 || r.chance(0.5) });
  // Two on the streets to its gates, those the survivor is likeliest to come by.
  approaches(camp)
    .filter((q) => inCity(q.cx) && inCity(q.cz) && inCity(q.alongX ? q.cz + 1 : q.cx + 1))
    .sort((p, q) => Math.hypot(...middle(p)) - Math.hypot(...middle(q)))
    .slice(0, 2)
    .forEach(add);
  while (checkpoints.length < CHECKPOINT_COUNT) {
    // Each of the others as far from all there is as chance allows, and not at the door of the plaza in the middle.
    const roads = blocks
      .flatMap(([cx, cz]) => [true, false].map((alongX) => ({ cx, cz, alongX })))
      .filter((q) => (q.alongX ? inCity(q.cz + 1) : inCity(q.cx + 1)))
      .filter((q) => {
        const [x, z] = middle(q);
        return Math.hypot(x, z) > 1.4 && Math.hypot(x, z) < 3.6 && Math.hypot(x - ax - 0.5, z - az - 0.5) > 2.6 && checkpoints.map(middle).every(([u, v]) => Math.hypot(x - u, z - v) > 2);
      });
    add(r.pick(roads));
  }
  return { camp, checkpoints };
}

let known: { seed: number; places: Places } | null = null;

/** The special places of a city. */
export function placesOf(seed: number): Places {
  if (known?.seed !== seed) known = { seed, places: plan(seed) };
  return known.places;
}

/** The quarter of the camp on the chunk (cx, cz), if it is one of its four. */
export function campAt(seed: number, cx: number, cz: number): CampQuarter | null {
  const { camp } = placesOf(seed);
  const [i, j] = [cx - camp.cx, cz - camp.cz];
  if (i < 0 || i > 1 || j < 0 || j > 1) return null;
  return { camp, x: i === 0 ? CHUNK_SIZE : 0, z: j === 0 ? CHUNK_SIZE : 0 };
}

export const checkpointAt = (seed: number, cx: number, cz: number, alongX: boolean): Checkpoint | null =>
  placesOf(seed).checkpoints.find((c) => c.cx === cx && c.cz === cz && c.alongX === alongX) ?? null;
