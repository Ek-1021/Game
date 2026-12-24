/**
 * What stands in the streets, one generator per layout PropType, in model
 * space (standing on y = 0, facing +Z, centred on its footprint). Modelled
 * props (models.ts) are written into the block's mesh; a plain one is a
 * geometry of its own, which the chunk builder keeps as a template.
 */
import type { BufferGeometry } from 'three';
import type { Rng } from '../../../core/rng';
import type { PropType } from '../../../sim/city-layout';
import { PROP_TYPE_ORDER } from '../../../sim/prop-shapes';
import type { Kit } from '../../city/kit';
import { MeshBuilder } from '../../city/mesh-builder';
import { debris, dumpster, fireBarrel, rubblePile, trashBags, wallRuin } from './junk';
import { bush, deadTree, fountain, planter, tree } from './nature';
import type { PropBuilder } from './shared';
import { barrier, bench, booth, cone, hydrant, LAMP_HEADS, lampGlow, streetlight, trafficLight } from './street';
import { MODELS, type PropModel } from './models';

export { LAMP_HEADS, lampGlow };

/** Layout props that lie flat on the ground: the ground builder draws them (art/ground.ts), not a model. */
const FLAT = ['manhole', 'crosswalk', 'crack', 'puddle', 'parkingLine'] as const satisfies readonly PropType[];
export type FlatProp = (typeof FLAT)[number];
/** Layout props with a model. */
export type SolidProp = Exclude<PropType, FlatProp>;

export function isSolid(type: PropType): type is SolidProp {
  return !(FLAT as readonly PropType[]).includes(type);
}

/** Not modelled yet: drawn in plain colours (each goes when its model comes). */
const PLAIN = {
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
} satisfies Partial<Record<SolidProp, PropBuilder>>;
export type PlainProp = keyof typeof PLAIN;
export type ModelledProp = Exclude<SolidProp, PlainProp>;

export const isModelled = (type: SolidProp): type is ModelledProp => type in MODELS;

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
};

/**
 * 'size': the placement's `scale` is a real dimension the generator builds
 * to (wall length, rubble footprint). 'uniform': the chunk builder scales
 * the template uniformly.
 */
export function propSizeKind(type: PropType): 'size' | 'uniform' {
  return type === 'wallRuin' || type === 'rubblePile' ? 'size' : 'uniform';
}

const variantOf = (type: SolidProp, variant: number): number => {
  const n = PROP_VARIANTS[type];
  return ((Math.floor(variant) % n) + n) % n;
};

/** A plain prop as a geometry of its own. */
export function buildProp(type: PlainProp, variant: number, rng: Rng, size = 1): BufferGeometry {
  return (PLAIN[type] as PropBuilder)(variantOf(type, variant), rng, size);
}

/** Adds a modelled prop where the builder stands. */
export function raiseProp(b: MeshBuilder, kit: Kit, type: ModelledProp, variant: number, rng: Rng, size = 1): void {
  (MODELS[type] as PropModel)(b, kit, variantOf(type, variant), rng, size);
}

/** Either kind on its own, at the origin (the lab, tests). */
export function propAlone(kit: Kit, type: SolidProp, variant: number, rng: Rng, size = 1): BufferGeometry {
  if (!isModelled(type)) return buildProp(type as PlainProp, variant, rng, size);
  const b = new MeshBuilder(true);
  raiseProp(b, kit, type, variant, rng, size);
  return b.build();
}
