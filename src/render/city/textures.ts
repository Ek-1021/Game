/**
 * The city's two texture arrays: a colour picture and a detail picture
 * (red/green: the surface's normal, blue: height, gloss or cover) for each
 * surface in pictures.json. One pair serves the ground, the buildings and
 * every mark on them, so a whole chunk needs no texture changes.
 *
 * Until the files have come every surface is drawn in its average colour, so
 * the city never waits for them. On the graphics card the arrays are filled
 * layer by layer from decoded pictures (no copy in the page's memory), a few
 * a frame. Pages with words on them (shop signs, writing on walls and road)
 * come once for each language of the game.
 */
import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipmapNearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { Lang } from '../../config/strings';
import { persist, Reconnections } from '../../core/persist';
import type { QualityLevel } from '../quality';
import { fetchBlob, type FetchBlob, textureOf } from '../skin/cast';
import { type Surface, SURFACES } from './pictures';

const FILES = import.meta.glob<string>('../../assets/city/*.{webp,jpg}', { eager: true, query: '?url', import: 'default' });

/** Pictures copied to the graphics card in one frame. */
const PER_FRAME = 4;

export interface CityUniforms {
  uCityColor: { value: DataArrayTexture };
  uCityDetail: { value: DataArrayTexture };
}

function setUp(t: DataArrayTexture, color: boolean): DataArrayTexture {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  // Relief hides the step from one size to the next; colour would show it.
  t.minFilter = color ? LinearMipmapLinearFilter : LinearMipmapNearestFilter;
  t.generateMipmaps = true;
  // The camera looks down steeply: two samples cover the slant.
  t.anisotropy = color ? 2 : 1;
  if (color) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** One pixel for each surface: its average colour, and a flat, middling detail. */
function stand(color: boolean): DataArrayTexture {
  const data = new Uint8Array(SURFACES.length * 4);
  SURFACES.forEach((s, i) => {
    if (color) {
      const hex = s.mean.getHex(SRGBColorSpace);
      data.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], i * 4);
    } else {
      // Marks stay unseen, and nothing shines.
      data.set([128, 128, s.kind === 'tiled' ? 128 : 0, 255], i * 4);
    }
  });
  return setUp(new DataArrayTexture(data, 1, 1, SURFACES.length), color);
}

interface Job {
  color: boolean;
  layer: number;
  texture: Texture;
}

/** What a set of pictures was asked for with. */
interface Wanted {
  level: QualityLevel;
  lang: Lang;
  get: FetchBlob;
  net: EventTarget;
}

const ALL = SURFACES.map((_, i) => i);
const SPOKEN = ALL.filter((i) => SURFACES[i]?.spoken);

export class CityTextures {
  readonly uniforms: CityUniforms = { uCityColor: { value: stand(true) }, uCityDetail: { value: stand(false) } };
  /** Told the addresses of the pictures each time a whole set has come. */
  onLoaded: ((urls: readonly string[]) => void) | null = null;
  /** Decoded, waiting to be copied to the graphics card. */
  private readonly ready: Job[] = [];
  private arrays: { color: DataArrayTexture; detail: DataArrayTexture } | null = null;
  private copied = 0;
  /** Pictures each array still waits for. */
  private left = { color: SURFACES.length, detail: SURFACES.length };
  private run = 0;
  private watching = false;
  private last: Wanted | null = null;

  /** True once every picture is on the graphics card. */
  get complete(): boolean {
    return this.copied === SURFACES.length * 2;
  }

  /** Fetches the pictures (the small ones below high graphics); a file that fails is asked for again. */
  async load(level: QualityLevel, lang: Lang, get: FetchBlob = fetchBlob, net: EventTarget = window): Promise<void> {
    // The pictures shown so far stay until the new ones are complete.
    if (this.arrays && this.arrays.color !== this.uniforms.uCityColor.value) this.dropArrays();
    this.arrays = null;
    await this.fetchLayers(ALL, { level, lang, get, net });
  }

  /** Fetches the pictures of these layers for the arrays being filled; what was still on its way is given up. */
  private async fetchLayers(layers: readonly number[], want: Wanted): Promise<void> {
    const run = ++this.run;
    this.last = want;
    const { level, lang, get, net } = want;
    for (const j of this.ready.splice(0)) (j.texture.image as unknown as ImageBitmap).close();
    this.copied = (SURFACES.length - layers.length) * 2;
    this.left = { color: layers.length, detail: layers.length };
    const link = new Reconnections(net);
    const small = level === 'high' ? '' : '.s';
    const urls: string[] = [];
    const one = async (layer: number, color: boolean): Promise<void> => {
      const s = SURFACES[layer] as Surface;
      const name = s.spoken ? `${s.name}-${lang}` : s.name;
      const file = color ? `${name}_col${small}.webp` : `${name}_nrm${small}.jpg`;
      const url = FILES[`../../assets/city/${file}`];
      if (!url) throw new Error(`city picture missing: ${file}`);
      urls.push(url);
      const blob = await persist(() => get(url), link, (reason) => console.warn(`A city picture did not load (${file}):`, reason));
      const texture = await textureOf(blob, false);
      if (run === this.run) this.ready.push({ color, layer, texture });
      else (texture.image as unknown as ImageBitmap).close();
    };
    await Promise.all(layers.flatMap((i) => [one(i, true), one(i, false)]));
    link.close();
    if (run === this.run) this.onLoaded?.(urls);
  }

  /** Fetches the other size when the graphics setting asks for it. */
  onQuality(level: QualityLevel): void {
    const l = this.last;
    if (l && (l.level === 'high') !== (level === 'high')) void this.load(level, l.lang, l.get, l.net);
  }

  /** The words of the city follow the game's language: only the pages that have any are fetched, and painted over the old ones. */
  onLanguage(lang: Lang): void {
    const l = this.last;
    if (!l || l.lang === lang) return;
    if (!this.complete) {
      void this.load(l.level, lang, l.get, l.net);
      return;
    }
    this.arrays = { color: this.uniforms.uCityColor.value, detail: this.uniforms.uCityDetail.value };
    void this.fetchLayers(SPOKEN, { ...l, lang });
  }

  /** Copies what has come to the graphics card; swaps the pictures in when the last one is there. */
  upload(renderer: WebGLRenderer, most = PER_FRAME): void {
    if (this.ready.length === 0) return;
    if (!this.watching) {
      this.watching = true;
      // A lost graphics context takes the pictures with it: fetch them (from the browser's cache) and copy them again.
      renderer.domElement.addEventListener('webglcontextrestored', () => {
        this.arrays = null;
        const l = this.last;
        if (l) void this.load(l.level, l.lang, l.get, l.net);
      });
    }
    for (let k = 0; k < most && this.ready.length > 0; k++) {
      const job = this.ready.shift() as Job;
      const image = job.texture.image as unknown as ImageBitmap;
      this.arrays ??= { color: this.allocate(renderer, image.width, true), detail: this.allocate(renderer, image.width, false) };
      const into = job.color ? this.arrays.color : this.arrays.detail;
      this.copied++;
      // The smaller sizes are worked out from the whole array, once, with its last picture.
      const last = --this.left[job.color ? 'color' : 'detail'] === 0;
      into.mipmapsAutoUpdate = last;
      renderer.copyTextureToTexture(job.texture, into, null, new Vector3(0, 0, job.layer));
      image.close();
      job.texture.dispose();
      // That is the heaviest step of all: never for both arrays in one frame.
      if (last) break;
    }
    if (!this.complete || !this.arrays) return;
    const u = this.uniforms;
    // New words went straight onto the pages in use.
    if (u.uCityColor.value === this.arrays.color) return;
    u.uCityColor.value.dispose();
    u.uCityDetail.value.dispose();
    u.uCityColor.value = this.arrays.color;
    u.uCityDetail.value = this.arrays.detail;
  }

  dispose(): void {
    this.run++;
    for (const j of this.ready.splice(0)) (j.texture.image as unknown as ImageBitmap).close();
    this.uniforms.uCityColor.value.dispose();
    this.uniforms.uCityDetail.value.dispose();
    this.dropArrays();
  }

  private dropArrays(): void {
    this.arrays?.color.dispose();
    this.arrays?.detail.dispose();
  }

  /** Room for every layer and its smaller sizes on the graphics card, still empty. */
  private allocate(renderer: WebGLRenderer, size: number, color: boolean): DataArrayTexture {
    const t = setUp(new DataArrayTexture(null, size, size, SURFACES.length), color);
    t.source.dataReady = false;
    // The room for the smaller sizes is made here too, but working them out waits for the last picture:
    // doing it for the empty array was a long stall for nothing.
    t.mipmapsAutoUpdate = false;
    renderer.initTexture(t);
    return t;
  }
}
