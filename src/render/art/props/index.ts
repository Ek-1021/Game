/**
 * One generator per layout PropType. Each returns a fresh toolkit geometry
 * in model space (standing on y = 0, facing +Z, centred on its footprint);
 * the chunk builder caches one template per type/variant/size and bakes AO
 * into it once.
 */
import type { BufferGeometry } from 'three';
import type { Rng } from '../../../core/rng';
import type { PropType } from '../../../sim/city-layout';
import { debris, dumpster, fireBarrel, rubblePile, trashBags, wallRuin } from './junk';
import { bush, deadTree, fountain, planter, tree } from './nature';
import type { PropBuilder } from './shared';
import { barrier, bench, booth, cone, hydrant, LAMP_HEADS, lampGlow, streetlight, trafficLight } from './street';
import { car, carBurnt, van } from './vehicles';

export { LAMP_HEADS, lampGlow };

/** Layout props that lie flat on the ground: the ground builder draws them (art/ground.ts), not a model. */
const FLAT = ['manhole', 'crosswalk', 'crack', 'puddle', 'parkingLine'] as const satisfies readonly PropType[];
export type FlatProp = (typeof FLAT)[number];
/** Layout props with a model. */
export type SolidProp = Exclude<PropType, FlatProp>;

export function isSolid(type: PropType): type is SolidProp {
  return !(FLAT as readonly PropType[]).includes(type);
}

const BUILDERS: Record<SolidProp, PropBuilder> = {
  car,
  carBurnt,
  van,
  barrier,
  cone,
  streetlight,
  trafficLight,
  bench,
  tree,
  deadTree,
  bush,
  fountain,
  planter,
  trashBags,
  dumpster,
  fireBarrel,
  debris,
  rubblePile,
  wallRuin,
  booth,
  hydrant,
};

export const PROP_TYPES = Object.keys(BUILDERS) as readonly SolidProp[];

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
};

/**
 * 'size': the placement's `scale` is a real dimension the generator builds
 * to (wall length, rubble footprint). 'uniform': the chunk builder scales
 * the template uniformly.
 */
export function propSizeKind(type: PropType): 'size' | 'uniform' {
  return type === 'wallRuin' || type === 'rubblePile' ? 'size' : 'uniform';
}

export function buildProp(type: SolidProp, variant: number, rng: Rng, size = 1): BufferGeometry {
  const n = PROP_VARIANTS[type];
  const v = ((Math.floor(variant) % n) + n) % n;
  return BUILDERS[type](v, rng, size);
}
