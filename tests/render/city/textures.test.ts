import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Texture, WebGLRenderer } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANGS } from '../../../src/config/strings';
import { SURFACES } from '../../../src/render/city/pictures';
import { CityTextures } from '../../../src/render/city/textures';

const dir = fileURLToPath(new URL('../../../src/assets/city/', import.meta.url));

/** Stands in for the graphics card: notes what is made and copied, and whether room for mipmaps was asked for. */
function fakeCard() {
  const made: { room: boolean; now: boolean }[] = [];
  const copies: { layer: number; mipmaps: boolean; into: Texture }[] = [];
  let restored: (() => void) | null = null;
  const renderer = {
    domElement: { addEventListener: (_: string, f: () => void) => (restored = f) },
    initTexture: (t: Texture) => made.push({ room: t.generateMipmaps, now: t.mipmapsAutoUpdate }),
    copyTextureToTexture: (_a: Texture, into: Texture, _r: null, at: { z: number }) => copies.push({ layer: at.z, mipmaps: into.generateMipmaps && into.mipmapsAutoUpdate, into }),
  } as unknown as WebGLRenderer;
  return { renderer, made, copies, restore: () => restored?.() };
}

const net = new EventTarget();
const got: string[] = [];
const get = async (url: string): Promise<Blob> => {
  got.push(url);
  return new Blob([]);
};

beforeEach(() => {
  got.length = 0;
  vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close: () => {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('the picture files', () => {
  it('has both pictures of every surface in both sizes, and nothing else', () => {
    const pages = SURFACES.flatMap((s) => (s.spoken ? LANGS.map((lang) => `${s.name}-${lang}`) : [s.name]));
    const want = pages.flatMap((n) => ['', '.s'].flatMap((k) => [`${n}_col${k}.webp`, `${n}_nrm${k}.jpg`]));
    for (const f of want) expect(existsSync(dir + f), f).toBe(true);
    const have = readdirSync(dir).filter((f) => /\.(webp|jpg)$/.test(f));
    expect(have.sort()).toEqual(want.sort());
  });
});

describe('CityTextures', () => {
  it('shows average colours until the last picture is on the card, then swaps all in at once', async () => {
    const card = fakeCard();
    const t = new CityTextures();
    const stand = t.uniforms.uCityColor.value;
    expect(stand.image.width).toBe(1);
    await t.load('high', 'en', get, net);
    t.upload(card.renderer);
    expect(card.copies.length).toBeLessThan(SURFACES.length);
    expect(t.uniforms.uCityColor.value).toBe(stand);
    while (!t.complete) t.upload(card.renderer);
    expect(t.uniforms.uCityColor.value).not.toBe(stand);
    expect(card.copies).toHaveLength(SURFACES.length * 2);
  });

  it('makes room for the smaller sizes at the start, and works them out once, after the last layer', async () => {
    // Without that room every surface shimmers from afar, and nothing else tells.
    const card = fakeCard();
    const t = new CityTextures();
    await t.load('high', 'en', get, net);
    while (!t.complete) t.upload(card.renderer, 99);
    expect(card.made).toEqual([{ room: true, now: false }, { room: true, now: false }]);
    for (const into of [t.uniforms.uCityColor.value, t.uniforms.uCityDetail.value]) {
      const mine = card.copies.filter((c) => c.into === into);
      expect(mine).toHaveLength(SURFACES.length);
      expect(mine.map((c) => c.mipmaps)).toEqual(mine.map((_, i) => i === mine.length - 1));
    }
  });

  it('never works out the smaller sizes of both arrays in one frame', async () => {
    const card = fakeCard();
    const t = new CityTextures();
    await t.load('high', 'en', get, net);
    while (!t.complete) {
      const before = card.copies.length;
      t.upload(card.renderer, 99);
      expect(card.copies.slice(before).filter((c) => c.mipmaps).length).toBeLessThanOrEqual(1);
    }
  });

  it('takes the small pictures below high graphics, and the other size when the setting changes', async () => {
    const card = fakeCard();
    const t = new CityTextures();
    await t.load('medium', 'en', get, net);
    expect(got.every((u) => /\.s\.(webp|jpg)/.test(u))).toBe(true);
    while (!t.complete) t.upload(card.renderer, 99);
    const small = t.uniforms.uCityColor.value;
    got.length = 0;
    t.onQuality('low');
    expect(got).toHaveLength(0);
    t.onQuality('high');
    await vi.waitFor(() => expect(got).toHaveLength(SURFACES.length * 2));
    expect(got.some((u) => /\.s\.(webp|jpg)/.test(u))).toBe(false);
    // The old ones stay on screen meanwhile.
    expect(t.uniforms.uCityColor.value).toBe(small);
    await vi.waitFor(() => {
      t.upload(card.renderer, 99);
      expect(t.complete).toBe(true);
    });
    expect(t.uniforms.uCityColor.value).not.toBe(small);
  });

  describe('the words of the city', () => {
    const spoken = SURFACES.flatMap((s, i) => (s.spoken ? [i] : []));

    /** A city with all its pictures in one language. */
    async function city(card: ReturnType<typeof fakeCard>): Promise<CityTextures> {
      const t = new CityTextures();
      await t.load('high', 'en', get, net);
      while (!t.complete) t.upload(card.renderer, 99);
      got.length = 0;
      card.copies.length = 0;
      return t;
    }

    it('are fetched in the language asked for only', async () => {
      await new CityTextures().load('high', 'tr', get, net);
      expect(got).toHaveLength(SURFACES.length * 2);
      expect(got.filter((u) => /-tr_/.test(u))).toHaveLength(spoken.length * 2);
      expect(got.filter((u) => /-en_/.test(u))).toHaveLength(0);
    });

    it('change with the language: only those pages come again, onto the arrays in use', async () => {
      const card = fakeCard();
      const t = await city(card);
      const { uCityColor, uCityDetail } = t.uniforms;
      const before = [uCityColor.value, uCityDetail.value];
      let gone = 0;
      for (const a of before) a.addEventListener('dispose', () => gone++);
      t.onLanguage('en');
      expect(got).toHaveLength(0);
      t.onLanguage('tr');
      await vi.waitFor(() => {
        t.upload(card.renderer, 99);
        expect(t.complete).toBe(true);
      });
      expect(got).toHaveLength(spoken.length * 2);
      expect(got.every((u) => /-tr_/.test(u))).toBe(true);
      expect([uCityColor.value, uCityDetail.value]).toEqual(before);
      expect(gone).toBe(0);
      expect(card.made).toHaveLength(2);
      for (const into of before) {
        const mine = card.copies.filter((c) => c.into === into);
        expect(mine.map((c) => c.layer).sort()).toEqual([...spoken].sort());
        expect(mine.map((c) => c.mipmaps)).toEqual(mine.map((_, i) => i === mine.length - 1));
      }
    });

    it('stay in the language last chosen when the size changes', async () => {
      const t = await city(fakeCard());
      t.onLanguage('tr');
      t.onQuality('medium');
      await vi.waitFor(() => expect(got.filter((u) => /-tr_.*\.s\./.test(u))).toHaveLength(spoken.length * 2));
      expect(got.some((u) => /-en_/.test(u))).toBe(false);
    });

    it('chosen before the pictures have come, starts over in that language', async () => {
      const card = fakeCard();
      const t = new CityTextures();
      const first = t.load('high', 'en', get, net);
      t.onLanguage('tr');
      await first;
      await vi.waitFor(() => {
        t.upload(card.renderer, 99);
        expect(t.complete).toBe(true);
      });
      expect(card.copies).toHaveLength(SURFACES.length * 2);
      expect(got.filter((u) => /-tr_/.test(u))).toHaveLength(spoken.length * 2);
    });
  });

  it('says which pictures it used once a whole set has come', async () => {
    const t = new CityTextures();
    const used: string[] = [];
    t.onLoaded = (urls) => used.push(...urls);
    await t.load('medium', 'en', get, net);
    expect(used.sort()).toEqual([...got].sort());
  });

  it('fetches everything again after the graphics card was lost', async () => {
    const card = fakeCard();
    const t = new CityTextures();
    await t.load('high', 'en', get, net);
    while (!t.complete) t.upload(card.renderer, 99);
    got.length = 0;
    card.restore();
    await vi.waitFor(() => expect(got).toHaveLength(SURFACES.length * 2));
  });
});
