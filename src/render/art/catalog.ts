/**
 * Every inspectable model, by name, for lab.html?model=<name>. Builders
 * return a fresh Object3D standing on y = 0, facing +Z.
 */
import { Mesh, type Object3D } from 'three';
import { LOOT_KINDS, type LootKind } from '../../config/balance';
import { PAL } from '../../config/palette';
import { Rng } from '../../core/rng';
import { bakeAO } from './ao';
import { CAST_CATALOG } from './cast-catalog';
import { buildingGallery, chunkGallery, cityStuff, PROP_CATEGORIES, propGallery } from './city-catalog';
import { chamferBox, extrudeProfile, glow, hull, jitter, lathe, merge, place, prism, taperBox } from './geo';
import { createFlatMaterial } from './material';
import { buildCrate, buildLoot } from './models/crate';

export interface CatalogModel {
  object: Object3D;
  /** Its size, where the geometry does not say (a skinned character). */
  bounds?: { height: number; radius: number };
  /** Advance the animation to time `t` (seconds since the model was built). */
  update?(t: number): void;
}

export interface CatalogEntry {
  /** `anim` is one of `anims` (the first when the URL names none). */
  build(anim: string): CatalogModel | Promise<CatalogModel>;
  note: string;
  anims?: readonly string[];
  /** Close-up camera pitch (degrees); large layouts read better from higher up. */
  pitchDeg?: number;
}

const still = (object: Object3D): CatalogModel => ({ object });

/** Toolkit swatch: one of each primitive under the game's light, AO baked. */
function toolkitSample(): Object3D {
  const rng = new Rng(11);
  const rockPts: [number, number, number][] = [];
  for (let i = 0; i < 12; i++) rockPts.push([rng.range(-0.35, 0.35), rng.range(0, 0.4), rng.range(-0.3, 0.3)]);
  const parts = [
    place(chamferBox(3.2, 0.2, 1.6, 0.05, PAL.concrete), { pos: [0, 0.1, 0] }),
    place(taperBox(0.3, 0.3, 0.46, 0.46, 1.4, 0.04, PAL.brick), { pos: [-1.2, 0.9, 0] }),
    place(lathe([[0, 0], [0.22, 0.02], [0.3, 0.25], [0.16, 0.55], [0.2, 0.7], [0, 0.7]], 9, PAL.rust), {
      pos: [-0.45, 0.2, 0.2],
    }),
    place(prism(6, 0.18, 0.24, 0.9, PAL.metal), { pos: [0.25, 0.65, -0.3] }),
    place(
      extrudeProfile([[0, 0], [0.7, 0], [0.7, 0.16], [0.16, 0.16], [0.16, 0.6], [0, 0.6]], 0.3, 0.03, PAL.awningTeal),
      { pos: [0.6, 0.2, 0.25], rot: [0, -0.4, 0] },
    ),
    place(jitter(hull(rockPts, PAL.rubble), 0.03, rng), { pos: [1.25, 0.2, -0.2] }),
    glow(place(prism(8, 0.07, 0.07, 0.14, PAL.acid), { pos: [0.25, 1.17, -0.3] }), 1),
  ];
  const geo = merge(parts);
  bakeAO(geo, { samples: 32, distance: 0.6, groundY: 0 });
  const mesh = new Mesh(geo, createFlatMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export const CATALOG: Record<string, CatalogEntry> = {
  ...CAST_CATALOG,
  crate: { build: () => still(new Mesh(buildCrate(), createFlatMaterial())), note: 'İkmal sandığı — zeytin yeşili askerî sandık, sarı yıldız' },
  loot: {
    build: (anim) => still(new Mesh(buildLoot((LOOT_KINDS as readonly string[]).includes(anim) ? (anim as LootKind) : 'heal'), createFlatMaterial())),
    note: 'Sandık ganimeti — sağlık çantası, XP, cephane kutusu, bantlı şarjörler',
    anims: LOOT_KINDS,
  },
  toolkit: {
    build: () => still(toolkitSample()),
    note: 'Araç seti örneği: pahlı kutu, incelen kutu, torna, prizma, profil, kaya',
  },
  props: {
    build: (anim) => still(propGallery(anim)),
    note: 'Şehir eşyaları — kategori başına her tür ve varyant (AO pişmiş)',
    anims: Object.keys(PROP_CATEGORIES),
    pitchDeg: 40,
  },
  buildings: {
    build: async (anim) => still(buildingGallery(anim, await cityStuff())),
    note: 'Binalar — her stil az, yarı ve çok yıkılmış hâlde',
    anims: ['shop', 'apartment', 'tower'],
    pitchDeg: 24,
  },
  chunk: {
    build: async (anim) => still(chunkGallery(anim, await cityStuff())),
    note: 'Şehir bloğu — oyundaki gibi kurulmuş tam parça (tohum 7)',
    anims: ['buildings', 'park', 'plaza', 'parking', 'rubble'],
    pitchDeg: 50,
  },
};
