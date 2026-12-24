/**
 * Every gun's model, loaded from files: all of them share one set of textures,
 * so all of them are drawn with one material.
 */
import type { BufferGeometry } from 'three';
import type { WeaponId } from '../../../config/balance';
import type { SkinTextures } from '../../skin/skin-material';
import type { GunLook } from './guns';

/** What is drawn from the rack: each gun's look, the flamethrower's pack, the rocket in flight. */
export const RACK_ITEMS = [
  'pistol',
  'rifle',
  'rifleDrum',
  'shotgun',
  'sniper',
  'minigun',
  'rocket',
  'flamethrower',
  'flamePack',
  'rocketShell',
] as const satisfies readonly (GunLook | 'flamePack' | 'rocketShell')[];
export type RackItem = (typeof RACK_ITEMS)[number];

export class GunRack {
  constructor(
    private readonly models: Readonly<Record<RackItem, BufferGeometry>>,
    readonly textures: SkinTextures,
  ) {}

  gun(item: RackItem): BufferGeometry {
    return this.models[item];
  }

  /** How far a gun stands out on its right side, which lies on the soldier when it is slung (gun space −X, m). */
  leftDepth(gun: WeaponId): number {
    const g = this.models[gun];
    if (!g.boundingBox) g.computeBoundingBox();
    return -g.boundingBox!.min.x;
  }
}
