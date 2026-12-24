/**
 * Lab galleries for the city art (lab.html?model=props|buildings|chunk):
 * every prop variant by category, each building style in three states of
 * ruin, and a whole city block by kind, built exactly as the game builds
 * them (templates with baked AO, the chunk builder).
 */
import { Box3, Group, type Material, Mesh, type BufferGeometry, type Object3D } from 'three';
import { type BlockKind, type BuildingStyle, CHUNK_SIZE, generateChunk } from '../../sim/city-layout';
import { buildChunkGeometry, PropTemplates } from '../city-chunk';
import { buildBuilding } from './buildings';
import { createFlatMaterial } from './material';
import kitUrl from '../../assets/city/kit.bin?url';
import propsUrl from '../../assets/city/props.bin?url';
import { createCityMaterial } from '../city/material';
import { MeshBuilder } from '../city/mesh-builder';
import { type Kit, loadKit } from '../city/kit';
import { CityTextures } from '../city/textures';
import { templateRng } from '../../sim/prop-shapes';
import { isModelled, lightLamp, type PlainProp, PROP_VARIANTS, propAlone, type SolidProp } from './props';

/** Prop types grouped as the lab shows them (one row per type, one column per variant). */
export const PROP_CATEGORIES: Record<string, readonly SolidProp[]> = {
  vehicles: ['car', 'van', 'carBurnt'],
  street: ['streetlight', 'trafficLight', 'barrier', 'cone', 'bench', 'booth', 'hydrant'],
  nature: ['tree', 'deadTree', 'bush', 'planter', 'fountain'],
  junk: ['dumpster', 'trashBags', 'fireBarrel', 'debris', 'rubblePile', 'wallRuin'],
};

/** Gallery layout (m): gap between items and the size shown for sized props. */
const GALLERY = {
  gap: 1.2,
  size: { rubblePile: 2.6, wallRuin: 7 } as Partial<Record<SolidProp, number>>,
  /** Block seed for the chunk gallery (the same one the screenshots use). */
  chunkSeed: 7,
  /** Ruin shown for each building style: barely, half and badly destroyed. */
  ruins: [0.15, 0.5, 0.85],
} as const;

/** What the city's galleries are made with: the modelled parts and the painted surfaces. */
export interface CityStuff {
  kit: Kit;
  textures: CityTextures;
}

let stuff: Promise<CityStuff> | null = null;

/** Fetches them once; the pictures fill in as they come. */
export function cityStuff(): Promise<CityStuff> {
  stuff ??= loadKit([kitUrl, propsUrl]).then((kit) => {
    const textures = new CityTextures();
    void textures.load('high');
    return { kit, textures };
  });
  return stuff;
}

function materials(t: CityTextures): { ground: Material; marks: Material; buildings: Material } {
  return {
    ground: createCityMaterial('ground', t.uniforms, { full: true }),
    marks: createCityMaterial('mark', t.uniforms, { full: true }),
    buildings: createCityMaterial('building', t.uniforms, { full: true }),
  };
}

function mesh(geo: BufferGeometry, mat: Material, item?: string): Mesh {
  const m = new Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (item) m.userData.item = item;
  return m;
}

/** Centres a group's contents on the origin in X and Z (it keeps standing on y = 0). */
function centre(root: Group): Group {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  const inner = new Group();
  for (const c of [...root.children]) inner.add(c);
  inner.position.set(-(box.min.x + box.max.x) / 2, 0, -(box.min.z + box.max.z) / 2);
  root.add(inner);
  return root;
}

/** Every variant of one prop category, in rows. `aoSamples` 0 skips the AO bake (tests). */
export function propGallery(category: string, stuff: CityStuff, aoSamples = 24): Group {
  const types = PROP_CATEGORIES[category] ?? PROP_CATEGORIES.vehicles!;
  const templates = new PropTemplates({ aoSamples });
  const solid = createFlatMaterial({ roughness: 0.9 });
  const real = materials(stuff.textures).buildings;
  const root = new Group();
  root.name = `props:${category}`;
  let z = 0;
  for (const type of types) {
    const row: { geo: BufferGeometry; box: Box3; v: number }[] = [];
    for (let v = 0; v < PROP_VARIANTS[type]; v++) {
      const size = GALLERY.size[type] ?? 1;
      const geo = isModelled(type) ? propAlone(stuff.kit, type, v, templateRng(type, v, 0), size) : templates.get(type as PlainProp, v, size);
      geo.computeBoundingBox();
      row.push({ geo, box: geo.boundingBox!.clone(), v });
    }
    const depth = Math.max(...row.map((r) => r.box.max.z - r.box.min.z));
    let x = 0;
    for (const { geo, box, v } of row) {
      const m = mesh(geo, isModelled(type) ? real : solid, `${type}:${v}`);
      m.onBeforeRender = (renderer) => stuff.textures.upload(renderer);
      m.position.set(x - box.min.x, 0, z + depth / 2 - (box.min.z + box.max.z) / 2);
      root.add(m);
      if (type === 'streetlight') {
        const b = new MeshBuilder(true);
        lightLamp(b, stuff.kit, v);
        const glow = mesh(b.build(), real);
        glow.position.copy(m.position);
        root.add(glow);
      }
      x += box.max.x - box.min.x + GALLERY.gap;
    }
    z += depth + GALLERY.gap;
  }
  return centre(root);
}

const STYLE_SIZE: Record<BuildingStyle, { w: number; d: number; floors: number }> = {
  shop: { w: 10, d: 8, floors: 2 },
  apartment: { w: 12, d: 10, floors: 5 },
  tower: { w: 14, d: 12, floors: 9 },
};

/** One building style, front to the camera (south), at three ruin levels. */
export function buildingGallery(style: string, stuff: CityStuff): Group {
  const s = (style in STYLE_SIZE ? style : 'apartment') as BuildingStyle;
  const size = STYLE_SIZE[s];
  const mat = materials(stuff.textures);
  const root = new Group();
  root.name = `buildings:${s}`;
  GALLERY.ruins.forEach((ruin, i) => {
    const x = i * (size.w + 4);
    const b = buildBuilding({ x: 0, z: 0, w: size.w, d: size.d, floors: size.floors, style: s, ruin, front: 2, seed: 101 + i * 17 }, stuff.kit);
    const solid = mesh(b.solid, mat.buildings, `${s}:${ruin}`);
    solid.onBeforeRender = (renderer) => stuff.textures.upload(renderer);
    const marks = mesh(b.marks, mat.marks);
    marks.castShadow = false;
    solid.position.x = x;
    marks.position.x = x;
    root.add(solid, marks);
  });
  return centre(root);
}

/** The first block of `kind` around the origin for the gallery seed. */
function chunkOfKind(kind: BlockKind) {
  for (let r = 0; r < 12; r++) {
    for (let cz = -r; cz <= r; cz++) {
      for (let cx = -r; cx <= r; cx++) {
        const layout = generateChunk(cx, cz, GALLERY.chunkSeed);
        if (layout.kind === kind) return layout;
      }
    }
  }
  return generateChunk(0, 0, GALLERY.chunkSeed);
}

/** A whole city block of one kind, centred on the origin. */
export function chunkGallery(kind: string, stuff: CityStuff, aoSamples = 24): Group {
  const kinds: readonly BlockKind[] = ['buildings', 'park', 'plaza', 'parking', 'rubble'];
  const k = (kinds as readonly string[]).includes(kind) ? (kind as BlockKind) : 'buildings';
  const layout = chunkOfKind(k);
  const geo = buildChunkGeometry(layout, new PropTemplates({ aoSamples }), stuff.kit);
  const mat = materials(stuff.textures);
  const root = new Group();
  root.name = `chunk:${k}`;
  root.userData.kind = layout.kind;
  const inner = new Group();
  inner.position.set(-CHUNK_SIZE / 2, 0, -CHUNK_SIZE / 2);
  const layers: [keyof typeof geo, Material][] = [
    ['ground', mat.ground],
    ['marks', mat.marks],
    ['buildings', mat.buildings],
    ['props', createFlatMaterial({ roughness: 0.9 })],
  ];
  for (const [name, m] of layers) {
    const part = mesh(geo[name], m);
    part.name = name;
    part.castShadow = name !== 'ground' && name !== 'marks';
    if (name === 'ground') part.onBeforeRender = (renderer) => stuff.textures.upload(renderer);
    inner.add(part);
  }
  root.add(inner);
  return root;
}

/** Half-size (m) of the area a gallery covers, for the lab's shadow box. */
export function galleryExtent(root: Object3D): number {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  return Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
}
