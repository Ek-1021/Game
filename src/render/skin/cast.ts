/**
 * The characters' files, and those of the guns and supplies: which model and
 * textures each one is drawn with, and loading them. The files are written by scripts/models (see its README
 * for where each model comes from); the build gives them hashed names and
 * keeps them for offline play.
 */
import { type BufferGeometry, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { persist, Reconnections } from '../../core/persist';
import { GunRack, RACK_ITEMS, type RackItem } from '../art/models/gun-rack';
import { SUPPLY_ITEMS, supplyFile, type SupplyItem, SupplyRack } from '../art/models/supply-rack';
import { parseRigidModel, parseSkinModel, type SkinModel } from './skin-model';
import type { SkinTextures } from './skin-material';

export const CAST_NAMES = ['soldier', 'walkerA', 'walkerB', 'spitter', 'runner', 'tank', 'exploder', 'boss'] as const;
export type CastName = (typeof CAST_NAMES)[number];

export interface CastMember {
  model: SkinModel;
  textures: SkinTextures;
  /** Its colour texture has holes (torn cloth, hair). */
  cutout: boolean;
  /** Its torn cloth is a single sheet, seen from both sides. */
  twoSided: boolean;
}

export type Cast = Readonly<Record<CastName, CastMember>> & {
  readonly guns: GunRack;
  readonly supply: SupplyRack;
  /** What fights leave on the ground (fx/decals.ts). */
  readonly splats: Texture;
};

const FILES = import.meta.glob<string>('../../assets/models/*.{snm,webp,jpg}', { eager: true, query: '?url', import: 'default' });

/** Those whose colour texture has holes. Only they pay for the alpha test. */
const CUTOUT: ReadonlySet<CastName> = new Set(['soldier', 'walkerA', 'walkerB', 'spitter', 'boss']);
/** Those whose cloth is torn in the model itself: one sheet, no holes in the texture. */
const TORN: ReadonlySet<CastName> = new Set(['runner', 'exploder']);

/** How a character's surface is drawn. */
export function surfaceOf(name: CastName): Pick<CastMember, 'cutout' | 'twoSided'> {
  return { cutout: CUTOUT.has(name), twoSided: CUTOUT.has(name) || TORN.has(name) };
}

const urlOf = (file: string): string | undefined => FILES[`../../assets/models/${file}`];

export type FetchBlob = (url: string) => Promise<Blob>;

export const fetchBlob: FetchBlob = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.blob();
};

/** A picture file as a texture, decoded off the main thread; at most `maxSize` pixels wide. */
export async function textureOf(blob: Blob, color: boolean, maxSize = Infinity): Promise<Texture> {
  const opts: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let bitmap = await createImageBitmap(blob, opts);
  if (bitmap.width > maxSize) {
    const resizeHeight = Math.round((bitmap.height * maxSize) / bitmap.width);
    const small = await createImageBitmap(blob, { ...opts, resizeWidth: maxSize, resizeHeight, resizeQuality: 'high' });
    bitmap.close();
    bitmap = small;
  }
  const t = new Texture(bitmap as unknown as HTMLImageElement);
  t.flipY = false;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface LoadCastOptions {
  get?: FetchBlob;
  /** Share of the files that have come, 0..1. */
  onProgress?: (done: number) => void;
  maxTexture?: number;
  only?: readonly CastName[];
  /** Tells of a reconnection with an `online` event (the window). */
  net?: EventTarget;
}

/** Fetches every character; a file that fails is asked for again, for as long as it takes. */
export async function loadCast(o: LoadCastOptions = {}): Promise<Cast> {
  const get = o.get ?? fetchBlob;
  const link = new Reconnections(o.net ?? window);
  const names = o.only ?? CAST_NAMES;
  let done = 0;
  let all = 0;
  const file = async <T>(name: string, use: (blob: Blob) => Promise<T>): Promise<T> => {
    const url = urlOf(name);
    if (!url) throw new Error(`model file missing: ${name}`);
    all++;
    const got = await persist(() => get(url), link, (reason) => console.warn(`A model did not load (${name}):`, reason));
    const out = await use(got);
    o.onProgress?.(++done / all);
    return out;
  };
  const texturesOf = async (name: string): Promise<SkinTextures> => {
    const surface = `${name}_orm.jpg`;
    const [color, detail, orm] = await Promise.all([
      file(`${name}_col.webp`, (b) => textureOf(b, true, o.maxTexture)),
      file(`${name}_nrm.jpg`, (b) => textureOf(b, false, o.maxTexture)),
      urlOf(surface) ? file(surface, (b) => textureOf(b, false, o.maxTexture)) : undefined,
    ]);
    return { color, detail, ...(orm ? { surface: orm } : {}) };
  };
  const rack = async (): Promise<GunRack> => {
    const [textures, ...models] = await Promise.all([
      texturesOf('guns'),
      ...RACK_ITEMS.map((item) => file(`gun_${item}.snm`, async (b) => [item, parseRigidModel(await b.arrayBuffer())] as const)),
    ]);
    return new GunRack(Object.fromEntries(models) as Record<RackItem, BufferGeometry>, textures);
  };
  const supplies = async (): Promise<SupplyRack> => {
    const [textures, ice, ...models] = await Promise.all([
      texturesOf('loot'),
      file('frost.webp', async (b) => {
        const t = await textureOf(b, false, o.maxTexture);
        t.wrapS = RepeatWrapping;
        return t;
      }),
      ...SUPPLY_ITEMS.map((item) => file(`${supplyFile(item)}.snm`, async (b) => [item, parseRigidModel(await b.arrayBuffer())] as const)),
    ]);
    return new SupplyRack(Object.fromEntries(models) as Record<SupplyItem, BufferGeometry>, textures, ice);
  };
  const props = o.only && !o.only.includes('soldier') ? [undefined, undefined, undefined] : ([rack(), supplies(), file('splats.webp', (b) => textureOf(b, false, o.maxTexture))] as const);
  const members = await Promise.all(
    names.map(async (name): Promise<[CastName, CastMember]> => {
      const [model, textures] = await Promise.all([
        file(`${name}.snm`, async (b) => parseSkinModel(await b.arrayBuffer())),
        texturesOf(name),
      ]);
      return [name, { model, textures, ...surfaceOf(name) }];
    }),
  );
  const [guns, supply, splats] = await Promise.all(props);
  const cast = { ...Object.fromEntries(members), guns, supply, splats } as unknown as Cast;
  link.close();
  return cast;
}
