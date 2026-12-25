/**
 * The city's painted surfaces: which layer of the texture array each one is,
 * how many metres it covers, and where the single pictures (windows, shop
 * fronts, cracks, graffiti …) lie on their pages. The files and pictures.json
 * are written by scripts/city.
 */
import { Color } from 'three';
import pictures from '../../assets/city/pictures.json';

export type SurfaceName =
  | 'asphalt' | 'pavement' | 'plaza' | 'dirt' | 'grass' | 'rubble' | 'concrete'
  | 'brick' | 'plaster' | 'panels' | 'roof' | 'tiles' | 'parquet' | 'inner' | 'metal' | 'sheet'
  | 'windows' | 'fronts' | 'marks' | 'stains' | 'things' | 'leaves' | 'army' | 'hangar';

export interface Surface {
  name: SurfaceName;
  /**
   * What the detail picture's blue is. 'tiled' (repeats): height; 'atlas': gloss; 'painted': gloss, and where it is
   * about .45 there is paint, which takes the corner's colour; 'decal': how much it covers; 'cutout': nothing is there below .5.
   */
  kind: 'tiled' | 'atlas' | 'painted' | 'decal' | 'cutout';
  /** Metres one picture covers. */
  size: number;
  /** It has words on it: there is one page for each language of the game, everything in the same place. */
  spoken: boolean;
  /** Average colour, drawn until the picture has come. */
  mean: Color;
}

export const SURFACES: readonly Surface[] = pictures.layers.map((l) => ({
  name: l.name as SurfaceName,
  kind: l.kind as Surface['kind'],
  size: l.size,
  spoken: 'spoken' in l,
  mean: new Color(parseInt(l.mean, 16)),
}));

/** Layer index by name. */
export const LAYER = Object.fromEntries(SURFACES.map((s, i) => [s.name, i])) as Record<SurfaceName, number>;

export const isPainted = (layer: number): boolean => SURFACES[layer]?.kind === 'painted';

export const sizeOf = (layer: number): number => (SURFACES[layer] as Surface).size;

/** One picture on a page. */
export interface Picture {
  layer: number;
  /** Texture coordinates of its corners (v runs down). */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Its true size (m). */
  w: number;
  h: number;
}

/** Pixels across a page in the coordinates of pictures.json. */
const PAGE = 1024;

export type PictureName = keyof typeof pictures.atlas;

export const PICTURES = Object.fromEntries(
  Object.entries(pictures.atlas).map(([name, r]) => {
    const [page, x, y, pw, ph, w, h] = r as [SurfaceName, number, number, number, number, number, number];
    return [name, { layer: LAYER[page], u0: x / PAGE, v0: y / PAGE, u1: (x + pw) / PAGE, v1: (y + ph) / PAGE, w, h }];
  }),
) as Record<PictureName, Picture>;
