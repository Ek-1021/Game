/**
 * Props made of modelled parts (props.bin, kit.bin) and the city's painted
 * surfaces: they are written straight into the block's own mesh, standing at
 * the builder's place (`MeshBuilder.stand`), facing +Z, on y = 0.
 *
 * What a body bumps into is described in src/sim/prop-shapes.ts; a test holds
 * the two together.
 */
import { Color } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { type Kit, pieceOf } from '../../city/kit';
import type { MeshBuilder, Tint } from '../../city/mesh-builder';
import { LAYER } from '../../city/pictures';
import { heapOf, ruinedWall, trashBagSpots } from '../../../sim/prop-shapes';
import { FLOOD } from '../../../sim/special-places';

export type PropModel = (b: MeshBuilder, kit: Kit, variant: number, rng: Rng, size: number) => void;

const tintOf = (hex: number, k = 1): Tint => {
  const c = new Color(hex);
  return [c.r * k, c.g * k, c.b * k];
};

const ORIGIN = { x: 0, y: 0, z: 0 } as const;

function car(b: MeshBuilder, kit: Kit, variant: number, rng: Rng): void {
  const paint = PAL.carPaints[variant % PAL.carPaints.length] as number;
  // Every other one is its mirror image, so that no two in a row have the same rust and the same flat tyre.
  const side = variant % 4 < 2 ? 1 : -1;
  b.piece(pieceOf(kit, variant % 2 === 0 ? 'sedan' : 'hatch'), { ...ORIGIN, scale: [side, 1, 1], tint: tintOf(paint, rng.range(0.52, 0.68)) });
}

function van(b: MeshBuilder, kit: Kit, variant: number, rng: Rng): void {
  const paint = PAL.carPaints[(variant + 2) % PAL.carPaints.length] as number;
  b.piece(pieceOf(kit, variant % 2 === 0 ? 'van_1' : 'van_2'), { ...ORIGIN, scale: [variant < 3 ? 1 : -1, 1, 1], tint: tintOf(paint, rng.range(0.52, 0.68)) });
}

function carBurnt(b: MeshBuilder, kit: Kit): void {
  b.piece(pieceOf(kit, 'burnt'), ORIGIN);
}

/** A piece just as it was modelled; what is painted on it takes `paint`. */
const plain = (names: readonly string[], paint?: number): PropModel => (b, kit, variant) => {
  b.piece(pieceOf(kit, names[variant % names.length]!), paint === undefined ? ORIGIN : { ...ORIGIN, cloth: tintOf(paint) });
};

/**
 * Where each street lamp's bulb sits, in model space (it faces +Z). The
 * layout puts a sidewalk lamp's light 1.6 m toward the road.
 */
export const LAMP_HEADS: readonly { y: number; z: number }[] = [
  { y: 5.8, z: 1.6 },
  { y: 6.05, z: 1.6 },
  { y: 4.1, z: 0 },
];

/** The glass of a lamp that burns, over the dead one of its model. */
export function lightLamp(b: MeshBuilder, kit: Kit, variant: number): void {
  const n = LAMP_HEADS.length;
  b.piece(pieceOf(kit, `lit_${(((variant % n) + n) % n) + 1}`), { ...ORIGIN, tint: tintOf(PAL.lampWarm), glow: 1 });
}

/** Plaster of a ruined wall's variants; the last is rendered in concrete. */
const RUIN_COATS: readonly { cloth: Tint; clothLayer?: number }[] = [
  { cloth: tintOf(0xc9c2b4) },
  { cloth: tintOf(0xc6ab84) },
  { cloth: tintOf(0xb9b6ae), clothLayer: LAYER.concrete },
];

function wallRuin(b: MeshBuilder, kit: Kit, variant: number, rng: Rng, len: number): void {
  const wall = ruinedWall(rng, len);
  const coat = RUIN_COATS[variant % RUIN_COATS.length]!;
  const tint = tintOf(0xffffff, rng.range(0.86, 1));
  for (const g of wall) {
    // Turned round, not mirrored: both faces are built alike.
    b.piece(pieceOf(kit, `ruin_${g.name}`), { x: g.x, y: 0, z: 0, yaw: g.flip ? Math.PI : 0, scale: [g.scale, 1, 1], tint, ...coat });
  }
}

function rubblePile(b: MeshBuilder, kit: Kit, variant: number, rng: Rng, side: number): void {
  const { name, scale } = heapOf(side);
  b.piece(pieceOf(kit, `pile_${name}${variant + 1}`), { ...ORIGIN, scale, tint: tintOf(0xffffff, rng.range(0.86, 1)) });
}

/** What `bag_1`…`bag_3` measure from their middle: across and up (m). */
const BAG = { rx: 0.295, ry: 0.25, kinds: 3 } as const;

function trashBags(b: MeshBuilder, kit: Kit, variant: number, rng: Rng): void {
  // Where the bags lie comes from the simulation, which gives each bag a collision circle.
  for (const { x, z, rx, ry, y } of trashBagSpots(rng, variant)) {
    b.piece(pieceOf(kit, `bag_${rng.int(1, BAG.kinds)}`), { x, y, z, yaw: rng.range(0, 6.28), scale: [rx / BAG.rx, ry / BAG.ry, rx / BAG.rx] });
  }
  b.piece(pieceOf(kit, 'litter'), ORIGIN);
}

function fireBarrel(b: MeshBuilder, kit: Kit): void {
  b.piece(pieceOf(kit, 'barrel'), { ...ORIGIN, cloth: tintOf(PAL.barrel) });
  b.piece(pieceOf(kit, 'embers'), { ...ORIGIN, tint: tintOf(PAL.ember), glow: 1 });
}

/** Everything on a tree answers to its place among what can open (cutaway.ts): leaves go, wood stays. */
function tree(b: MeshBuilder, kit: Kit, variant: number, rng: Rng): void {
  b.part = 'leaf';
  b.piece(pieceOf(kit, `tree_${variant + 1}`), { ...ORIGIN, tint: tintOf(0xffffff, rng.range(0.86, 1)) });
  b.part = 'shell';
}

/** What the army painted: some of it olive, some of it sand. */
const army = (names: readonly string[]): PropModel => (b, kit, variant) => {
  b.piece(pieceOf(kit, names[variant % names.length]!), { ...ORIGIN, cloth: tintOf(PAL.armyPaints[variant % PAL.armyPaints.length]!) });
};

/** An open tent and its posts: the first of pale canvas, the second a camouflage net. */
function canopy(b: MeshBuilder, kit: Kit, variant: number): void {
  b.piece(pieceOf(kit, `canopy_${variant + 1}`), { ...ORIGIN, cloth: tintOf(variant ? PAL.armyNet : PAL.armyCanvasPale) });
  b.piece(pieceOf(kit, 'canopy_posts'), ORIGIN);
}

/** Two for the soldiers, the third the field hospital's: pale, with the sign of first aid. */
function tentOf(b: MeshBuilder, kit: Kit, variant: number): void {
  b.piece(pieceOf(kit, `tent_${variant + 1}`), { ...ORIGIN, cloth: tintOf(variant === 2 ? PAL.armyCanvasPale : PAL.armyCanvas) });
}

const SUITCASES = [0x5a4030, 0x3c4a55, 0x6a5a3c] as const;
function luggage(b: MeshBuilder, kit: Kit, variant: number): void {
  b.piece(pieceOf(kit, `luggage_${variant + 1}`), { ...ORIGIN, cloth: tintOf(SUITCASES[variant]!) });
}

/** What one can walk under and has to see into: how far its roof reaches from the middle (m), from what height, up to where. */
export const ROOFS = {
  canopy: { reach: 2.3, from: 1.9, top: 2.95 },
  watchtower: { reach: 1.32, from: 2.45, top: 4.72 },
} as const;

/** Where the lamps of the light tower hang (it faces +Z). */
export const FLOOD_HEAD = { y: 5.45, z: FLOOD.reach } as const;

/** Its lamps, burning. */
export function lightTower(b: MeshBuilder, kit: Kit): void {
  b.piece(pieceOf(kit, 'light_tower_lit'), { ...ORIGIN, tint: tintOf(PAL.floodLight), glow: 1 });
}

/** The crown of each kind of tree, about its trunk (m): how far out its leaves reach, from what height, up to where. */
export const CROWNS: readonly { r: number; from: number; top: number }[] = [
  { r: 2.1, from: 1.9, top: 4.75 },
  { r: 2, from: 1, top: 5.1 },
  { r: 2.45, from: 2.55, top: 5 },
];

export const MODELS = {
  car,
  van,
  carBurnt,
  barrier: plain(['barrier']),
  cone: plain(['cone_1', 'cone_2']),
  streetlight: plain(['lamp_1', 'lamp_2', 'lamp_3'], PAL.metalLight),
  trafficLight: plain(['signal_1', 'signal_2']),
  bench: plain(['bench']),
  booth: plain(['booth'], PAL.boothPaint),
  hydrant: plain(['hydrant'], PAL.hydrant),
  trashBags,
  dumpster: plain(['dumpster_1', 'dumpster_2'], PAL.dumpster),
  fireBarrel,
  debris: plain(['debris_1', 'debris_2', 'debris_3', 'debris_4']),
  rubblePile,
  wallRuin,
  tree,
  deadTree: plain(['deadtree_1', 'deadtree_2', 'deadtree_3']),
  bush: plain(['bush_1', 'bush_2', 'bush_3']),
  planter: plain(['planter_1', 'planter_2']),
  fountain: plain(['fountain_1', 'fountain_2']),

  apc: army(['apc']),
  patrol: army(['patrol']),
  armyTruck: army(['truck']),
  hedgehog: plain(['hedgehog_1', 'hedgehog_2']),
  dragonTooth: plain(['tooth_1', 'tooth_2']),
  blastWall: plain(['blast_wall']),
  gabion: plain(['gabion_1', 'gabion_2']),
  sandbags: plain(['sandbags_1', 'sandbags_2'], PAL.armyCrate),
  razorWire: plain(['razor_1']),
  boomGate: plain(['boom_gate']),
  crowdFence: plain(['crowd_1', 'crowd_2']),
  tent: tentOf,
  canopy,
  cot: plain(['cot_1', 'cot_2', 'cot_3'], PAL.armyCanvas),
  campTable: plain(['desk_1', 'desk_2'], PAL.armyCrate),
  armyCrates: plain(['crates_1', 'crates_2', 'crates_3'], PAL.armyCrate),
  generator: plain(['generator'], PAL.armyPaints[1]),
  lightTower: plain(['light_tower'], PAL.armyPaints[1]),
  watchtower: plain(['watchtower']),
  armySign: plain(['sign_stop', 'sign_evac', 'sign_triage', 'sign_closed']),
  toilet: plain(['toilet'], PAL.toilet),
  luggage,
  tank: army(['tank']),
  helicopter: army(['helicopter']),
  container: army(['container']),
  windsock: plain(['windsock']),
} satisfies Record<string, PropModel>;
