/**
 * What stands in the streets, one model per layout PropType, in model space
 * (standing on y = 0, facing +Z, centred on its footprint), written into the
 * block's own mesh.
 */
import type { BufferGeometry } from 'three';
import type { Rng } from '../../../core/rng';
import type { PropType } from '../../../sim/city-layout';
import { PROP_TYPE_ORDER } from '../../../sim/prop-shapes';
import type { Kit } from '../../city/kit';
import { MeshBuilder } from '../../city/mesh-builder';
import { CROWNS, FLOOD_HEAD, LAMP_HEADS, lightLamp, lightTower, MODELS, type PropModel, ROOFS } from './models';

export { CROWNS, FLOOD_HEAD, LAMP_HEADS, lightLamp, lightTower, ROOFS };

/** Layout props that lie flat on the ground: the ground builder draws them (art/ground.ts), not a model. */
const FLAT = ['manhole', 'crosswalk', 'crack', 'puddle', 'parkingLine'] as const satisfies readonly PropType[];
export type FlatProp = (typeof FLAT)[number];
/** Layout props with a model. */
export type SolidProp = Exclude<PropType, FlatProp>;

export function isSolid(type: PropType): type is SolidProp {
  return !(FLAT as readonly PropType[]).includes(type);
}

export const PROP_TYPES: readonly SolidProp[] = PROP_TYPE_ORDER.filter(isSolid);

/** How many distinct looks each type has (the layout picks `variant` below this). */
export const PROP_VARIANTS: Record<SolidProp, number> = {
  car: 6,
  carBurnt: 1,
  van: 6,
  barrier: 1,
  cone: 2,
  streetlight: 3,
  trafficLight: 2,
  bench: 1,
  tree: 3,
  deadTree: 3,
  bush: 3,
  fountain: 2,
  planter: 2,
  trashBags: 3,
  dumpster: 2,
  fireBarrel: 1,
  debris: 4,
  rubblePile: 3,
  wallRuin: 3,
  booth: 1,
  hydrant: 1,
  apc: 2,
  patrol: 2,
  armyTruck: 2,
  hedgehog: 2,
  dragonTooth: 2,
  blastWall: 1,
  gabion: 2,
  sandbags: 2,
  razorWire: 1,
  boomGate: 1,
  crowdFence: 2,
  tent: 3,
  canopy: 2,
  cot: 3,
  campTable: 2,
  armyCrates: 3,
  generator: 1,
  lightTower: 1,
  watchtower: 1,
  armySign: 4,
  toilet: 1,
  luggage: 3,
  tank: 2,
  helicopter: 1,
  container: 2,
  windsock: 1,
};

/**
 * 'size': the placement's `scale` is a real dimension the model is built to
 * (wall length, rubble footprint). 'uniform': the chunk builder scales the
 * model as a whole.
 */
export function propSizeKind(type: PropType): 'size' | 'uniform' {
  return type === 'wallRuin' || type === 'rubblePile' ? 'size' : 'uniform';
}

const variantOf = (type: SolidProp, variant: number): number => {
  const n = PROP_VARIANTS[type];
  return ((Math.floor(variant) % n) + n) % n;
};

/** Adds a prop where the builder stands. */
export function raiseProp(b: MeshBuilder, kit: Kit, type: SolidProp, variant: number, rng: Rng, size = 1): void {
  (MODELS[type] as PropModel)(b, kit, variantOf(type, variant), rng, size);
}

/** A prop on its own, at the origin (the lab, tests). */
export function propAlone(kit: Kit, type: SolidProp, variant: number, rng: Rng, size = 1): BufferGeometry {
  const b = new MeshBuilder(true);
  raiseProp(b, kit, type, variant, rng, size);
  return b.build();
}
