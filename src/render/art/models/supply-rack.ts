/**
 * The supply crate and what it can hold, loaded from files: one model each,
 * all sharing one set of textures, so all of them are drawn with one material.
 * A gun is shown as itself, from the rack of guns.
 *
 * Every kind of loot reads by its outline and its colours before it is taken:
 * a medic's bag with a white cross (heal), an open can of belted red-tipped
 * rounds (damage), two magazines taped together (fire rate), a bundle of
 * light sticks in the XP's green, a horseshoe magnet with nails on its bare
 * poles, a frosted CO2 bottle (freeze) and a field manual with a sergeant's
 * chevrons (level up).
 */
import { type BufferGeometry, Matrix4, type Texture } from 'three';
import { LOOT_KINDS, type LootKind } from '../../../config/balance';
import { PAL } from '../../../config/palette';
import type { SkinTextures } from '../../skin/skin-material';

export type SupplyItem = 'crate' | Exclude<LootKind, 'gun'>;
export const SUPPLY_ITEMS: readonly SupplyItem[] = ['crate', ...LOOT_KINDS.filter((k) => k !== 'gun')];

/** The model file of an item, without its ending. */
export const supplyFile = (item: SupplyItem): string => (item === 'crate' ? 'crate' : `loot_${item}`);

export class SupplyRack {
  constructor(
    private readonly models: Readonly<Record<SupplyItem, BufferGeometry>>,
    readonly textures: SkinTextures,
    /** The ice a freeze puts on the screen's edges and on the street: a strip that repeats along its width. */
    readonly ice: Texture,
  ) {}

  model(item: SupplyItem): BufferGeometry {
    return this.models[item];
  }
}

/** The colour of each kind's glow on the street, its sparkle and its flash when the crate bursts: no two alike. */
export const LOOT_SIGNATURE: Readonly<Record<LootKind, number>> = {
  heal: PAL.lootMedkit,
  damage: PAL.lootRed,
  attackSpeed: PAL.lootTape,
  xpGain: PAL.xp,
  magnet: PAL.lootMagnet,
  freeze: PAL.frost,
  levelUp: PAL.lootRank,
  gun: PAL.lootGun,
};

/**
 * How each kind hangs over the street: `tilt` leans its top toward the camera
 * (rad), `sway` keeps it facing the camera, rocking, where turning all the way
 * round would show it upside down.
 */
export const LOOT_POSE: Readonly<Record<LootKind, { tilt: number; sway?: true }>> = {
  heal: { tilt: 0.16 },
  damage: { tilt: 0.12, sway: true },
  attackSpeed: { tilt: 0.42 },
  xpGain: { tilt: 0.34 },
  magnet: { tilt: 0.42 },
  freeze: { tilt: 0.3 },
  levelUp: { tilt: 0.42, sway: true },
  gun: { tilt: 0.42 },
};

/** The longest side of a gun lying as loot (m, before the loot's own scale): of the shortest gun and of the longest. */
const GUN_LENGTH = { from: 0.42, to: 0.66, shortest: 0.25, longest: 1.1 } as const;

/** Lays a gun model on its side, its barrel to the right, its middle at the origin's height above the ground. */
export function gunAsLoot(gun: BufferGeometry): Matrix4 {
  if (!gun.boundingBox) gun.computeBoundingBox();
  const { min, max } = gun.boundingBox!;
  const len = max.z - min.z;
  const L = GUN_LENGTH;
  const share = Math.max(0, Math.min(1, (len - L.shortest) / (L.longest - L.shortest)));
  const k = (L.from + (L.to - L.from) * share) / len;
  // Gun space: z along the barrel, y up. Lying: the barrel along x, its top away from the camera, its right side up.
  const lie = new Matrix4().set(0, 0, k, 0, -k, 0, 0, 0, 0, -k, 0, 0, 0, 0, 0, 1);
  const mid = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2] as const;
  return lie.multiply(new Matrix4().makeTranslation(-mid[0], -mid[1], -mid[2])).premultiply(new Matrix4().makeTranslation(0, ((max.x - min.x) / 2) * k, 0));
}
