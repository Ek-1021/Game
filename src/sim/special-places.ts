/**
 * Special places: corners of the city laid out by hand, where everything else comes from chance. The first are the army's,
 * from the days it still tried to hold the city: checkpoints across a road, and camps that fill a block.
 *
 * Every run has the same number of each, but in other parts of the city: where they stand is worked out from the seed alone,
 * so each chunk knows for itself what belongs on it. Pure data; city-layout.ts puts it down.
 */
import { MAP } from '../config/balance';
import { hash2, Rng } from '../core/rng';
import type { PropType } from './city-layout';

/** A thing of a place: what, where (two axes, m), which way it faces (radians, as PropPlacement.rot), which variant. */
export type Item = readonly [type: PropType, a: number, b: number, yaw?: number, variant?: number];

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
    ['gabion', 14, -2.35, Q, 0],
    ['razorWire', 15.3, -2.3, Q],
    ['cone', 13, 0.4],
    ['cone', 16.4, 1.1, 1, 1],
    ['gabion', 18.9, 2.35, Q, 1],
    ['sandbags', 20.3, 2.6, -Q, 0],
    ['patrol', 24.9, -2.66, -Q, 1],
    ['armyCrates', 25.4, 3.1, Q, 1],
    ['fireBarrel', 29.3, -3.4],
    ['armyCrates', 30.6, -3.2, Q, 2],
    ['armyTruck', 30.6, 2.6, -Q, 0],
    ['lightTower', 33.1, -2.9, -Q],
  ],
} as const satisfies Record<string, readonly Item[]>;
export type CheckpointDesign = keyof typeof CHECKPOINTS;

const row = (type: PropType, at: readonly number[], side: 'x' | 'z', where: number, variants: readonly number[] = [0]): Item[] =>
  at.map((k, i) => (side === 'x' ? [type, k, where, 0, variants[i % variants.length]!] : [type, where, k, Q, variants[i % variants.length]!]));

/** Where a landing pad is painted on the ground of a camp, from its middle (m). */
export const HELIPAD = { u: 6.9, v: 6.3, r: 3.9 } as const;

/**
 * Camps, seen from the middle of their block (28 × 28 m): −z is far from the camera, the main gate faces it. Each of the four
 * sides is open in its middle.
 */
export const CAMPS: Record<'evacuation' | 'base', readonly Item[]> = {
  /** Where the last people were to be flown out: a queue, a tent for the sick, a landing pad. */
  evacuation: [
    ...row('gabion', [-11.8, -8.5, -5.2, 5.2, 8.5, 11.8], 'x', 12.9, [0, 0, 1, 0, 0]),
    ...row('gabion', [-11.8, -8.5, -5.2, 5.2, 8.5, 11.8], 'x', -12.9, [0, 1, 0]),
    ...row('razorWire', [-10.6, -7.5, -4.4, 4.4, 7.5, 10.6], 'z', -12.95),
    ...row('blastWall', [-11.5, -9.95, -8.4, -6.85, -5.3, 5.3, 6.85, 8.4, 9.95, 11.5], 'z', 12.95),
    ['armySign', -2.9, 13.3, 0, 1],
    ['boomGate', 2.9, 12.7, H],
    // The queue, and what had to be left behind in it.
    ...row('crowdFence', [6.1, 8.5, 10.9], 'z', -2.6, [0, 1, 0]),
    ...row('crowdFence', [8.5, 10.9], 'z', 2.6, [0, 0]),
    ['luggage', -3.6, 10.6, 0.3, 0],
    ['luggage', -3.7, 7.7, 1.4, 1],
    ['luggage', 3.6, 10.9, 2.6, 2],
    ['luggage', 1.6, 6.3, 0.9, 1],
    // The sick.
    ['canopy', -7.4, 8.6, 0, 0],
    ['cot', -8.3, 8.2, Q, 1],
    ['cot', -6.4, 8.2, Q, 0],
    ['campTable', -7.4, 10.3, H, 0],
    ['armySign', -5.4, 5.5, 0, 2],
    ['cot', -10.9, 5.9, 0.05, 2],
    ['cot', -10.8, 4.6, -0.04, 2],
    ['cot', -10.9, 3.3, 0.07, 2],
    ['lightTower', -4.6, 3.1, H / 4],
    ['watchtower', 10.7, 10.8],
    // Where the soldiers slept.
    ['tent', -7.3, -7.6, Q, 0],
    ['generator', -9.4, -2.9, Q],
    ['toilet', -4.2, -2.9],
    ['toilet', -5.5, -2.85],
    ['tent', 5.7, -7.6, 0, 1],
    ['armyTruck', 10.8, -7, 0, 0],
    ['armyCrates', 8.6, -2.5, 0.05, 1],
    ['armyCrates', 6.9, -2.7, -0.08, 0],
    ['fireBarrel', 3.4, -2.6],
  ],
  /** Where the patrols set out from: vehicles, ammunition, a table under a camouflage net. */
  base: [
    ...row('gabion', [-11.8, -8.5, -5.2, 8.6, 11.8], 'x', 12.9, [0, 0, 0, 1]),
    ...row('gabion', [-11.8, -8.5, -5.2, 5.2, 8.5, 11.8], 'x', -12.9, [0, 1, 0]),
    ...row('blastWall', [-11.5, -9.95, -8.4, -6.85, -5.3, 5.3, 6.85, 8.4, 9.95, 11.5], 'z', -12.95),
    ...row('razorWire', [-10.6, -7.5, -4.4, 4.4, 7.5, 10.6], 'z', 12.95),
    ['armySign', -2.9, 13.3, 0, 0],
    ['boomGate', 2.7, 12.4, H],
    ['sandbags', 5.2, 12.2, 0, 1],
    ['hedgehog', -2.3, -13, 0.4, 0],
    ['hedgehog', 2.2, -13, 1.7, 1],
    ['apc', 9.1, 6.4, 0, 1],
    ['patrol', 4.7, 6.6, 0, 0],
    ['canopy', -6.8, 6.6, 0, 1],
    ['campTable', -6.4, 6.2, 0.06, 0],
    ['armyCrates', -7.9, 7.6, 0, 0],
    ['armyCrates', -10.8, 7.2, 0.04, 1],
    ['armyCrates', -10.9, 5.2, 0.3, 2],
    ['armyCrates', -10.9, 3.5, Q, 0],
    ['watchtower', -10.7, 10.8],
    ['lightTower', -4.6, 10.6, H * 0.8],
    ['tent', -7.3, -7.6, Q, 0],
    ['tent', 7.3, -7.6, -Q, 1],
    ['campTable', -4, -2.8, 0.3, 1],
    ['generator', 9.6, -2.8, Q],
    ['toilet', 5.2, -2.9],
    ['fireBarrel', 2.7, -2.7],
    ['fireBarrel', -3, 2.8],
  ],
};
export type CampDesign = keyof typeof CAMPS;

export interface Camp {
  readonly cx: number;
  readonly cz: number;
  readonly design: CampDesign;
  /** Quarters of a circle its plan is turned by. */
  readonly turn: number;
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
  readonly camps: readonly Camp[];
  readonly checkpoints: readonly Checkpoint[];
}

/** Checkpoints in a city, beside its camps. */
export const CHECKPOINT_COUNT = 4;

const inCity = (c: number): boolean => Math.abs(c) <= MAP.chunkRadius;
/** The middle of a checkpoint, in blocks. */
const middle = (r: { cx: number; cz: number; alongX: boolean }): [number, number] => (r.alongX ? [r.cx, r.cz + 0.5] : [r.cx + 0.5, r.cz]);

/** The road of the block (cx, cz) on the side the start lies: whoever comes from there meets it first. */
function roadTowardsStart(cx: number, cz: number): { cx: number; cz: number; alongX: boolean } {
  return Math.abs(cx) >= Math.abs(cz) ? { cx: cx > 0 ? cx - 1 : cx, cz, alongX: false } : { cx, cz: cz > 0 ? cz - 1 : cz, alongX: true };
}

function plan(seed: number): Places {
  const r = new Rng(hash2(0x5b, 0xa7, seed ^ 0x3c1f));
  const blocks: [number, number][] = [];
  for (let cz = -MAP.chunkRadius; cz <= MAP.chunkRadius; cz++) for (let cx = -MAP.chunkRadius; cx <= MAP.chunkRadius; cx++) blocks.push([cx, cz]);
  const ring = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z));
  // The first camp is a short walk from the start, the other on the far side of it.
  const [ax, az] = r.pick(blocks.filter(([x, z]) => ring(x, z) === 2 || (x !== 0 && z !== 0 && ring(x, z) === 1)));
  const [bx, bz] = r.pick(blocks.filter(([x, z]) => ring(x, z) === 3 && x * ax + z * az < 0));
  const camps: Camp[] = [
    { cx: ax, cz: az, design: 'evacuation', turn: r.int(0, 3) },
    { cx: bx, cz: bz, design: 'base', turn: r.int(0, 3) },
  ];

  const designs = Object.keys(CHECKPOINTS) as CheckpointDesign[];
  const checkpoints: Checkpoint[] = [];
  const add = (road: { cx: number; cz: number; alongX: boolean }) =>
    checkpoints.push({ ...road, design: designs[checkpoints.length % designs.length]!, turned: r.chance(0.5), lit: checkpoints.length < 2 || r.chance(0.5) });
  add(roadTowardsStart(ax, az));
  add(roadTowardsStart(bx, bz));
  while (checkpoints.length < CHECKPOINT_COUNT) {
    // Each of the others as far from all there is as chance allows, and not at the start's door.
    const roads = blocks
      .flatMap(([cx, cz]) => [true, false].map((alongX) => ({ cx, cz, alongX })))
      .filter((q) => (q.alongX ? inCity(q.cz + 1) : inCity(q.cx + 1)))
      .filter((q) => {
        const [x, z] = middle(q);
        return Math.hypot(x, z) > 1.4 && Math.hypot(x, z) < 3.6 && [...checkpoints.map(middle), ...camps.map((c) => [c.cx, c.cz] as const)].every(([u, v]) => Math.hypot(x - u, z - v) > 2);
      });
    add(r.pick(roads));
  }
  return { camps, checkpoints };
}

let known: { seed: number; places: Places } | null = null;

/** The special places of a city. */
export function placesOf(seed: number): Places {
  if (known?.seed !== seed) known = { seed, places: plan(seed) };
  return known.places;
}

export const campAt = (seed: number, cx: number, cz: number): Camp | null => placesOf(seed).camps.find((c) => c.cx === cx && c.cz === cz) ?? null;

export const checkpointAt = (seed: number, cx: number, cz: number, alongX: boolean): Checkpoint | null =>
  placesOf(seed).checkpoints.find((c) => c.cx === cx && c.cz === cz && c.alongX === alongX) ?? null;
