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

export const MODELS = { car, van, carBurnt } satisfies Record<string, PropModel>;
