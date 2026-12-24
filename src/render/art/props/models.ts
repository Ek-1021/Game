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
} satisfies Record<string, PropModel>;
