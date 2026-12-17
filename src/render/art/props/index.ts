/**
 * One generator per layout PropType. Each returns a fresh toolkit geometry
 * in model space (standing on y = 0, facing +Z, centred on its footprint);
 * the chunk builder caches one template per type/variant/size and bakes AO
 * into it once.
 */
import type { BufferGeometry } from 'three';
import type { Rng } from '../../../core/rng';
import type { PropType } from '../../../sim/city-layout';
import { crack, crosswalk, manhole, parkingLine, puddle } from './decals';
import { debris, dumpster, fireBarrel, rubblePile, trashBags, wallRuin } from './junk';
import { bush, deadTree, fountain, planter, tree } from './nature';
import type { PropBuilder } from './shared';
import { barrier, bench, booth, cone, hydrant, LAMP_HEADS, lampGlow, streetlight, trafficLight } from './street';
import { car, carBurnt, van } from './vehicles';

export { LAMP_HEADS, lampGlow };

/** Which merged chunk mesh a prop goes into. */
export type PropLayer = 'solid' | 'ground' | 'glass';

const BUILDERS: Record<PropType, PropBuilder> = {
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
  manhole,
  crosswalk,
  crack,
  puddle,
  parkingLine,
};

export const PROP_TYPES = Object.keys(BUILDERS) as readonly PropType[];

/** How many distinct looks each type has (the layout picks `variant` below this). */
export const PROP_VARIANTS: Record<PropType, number> = {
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
  manhole: 1,
  crosswalk: 1,
  crack: 3,
  puddle: 3,
  parkingLine: 1,
};

export const PROP_LAYER: Record<PropType, PropLayer> = Object.fromEntries(
  PROP_TYPES.map((t) => [t, t === 'puddle' ? 'glass' : t === 'manhole' || t === 'crosswalk' || t === 'crack' || t === 'parkingLine' ? 'ground' : 'solid']),
) as Record<PropType, PropLayer>;

/**
 * 'size': the placement's `scale` is a real dimension the generator builds
 * to (wall length, rubble footprint). 'uniform': the chunk builder scales
 * the template uniformly.
 */
export function propSizeKind(type: PropType): 'size' | 'uniform' {
  return type === 'wallRuin' || type === 'rubblePile' ? 'size' : 'uniform';
}

export function buildProp(type: PropType, variant: number, rng: Rng, size = 1): BufferGeometry {
  const n = PROP_VARIANTS[type];
  const v = ((Math.floor(variant) % n) + n) % n;
  return BUILDERS[type](v, rng, size);
}
