/** Loading the characters: every file asked for, progress told, and a file that fails asked for again. */
import { RepeatWrapping } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_SEC } from '../../src/core/persist';
import { CAST_NAMES, loadCast } from '../../src/render/skin/cast';
import { modelFile } from './support/cast';

const fileOf = (url: string) => url.split('/').pop()!.split('?')[0]!;
/** The model itself; a picture is not looked into here. */
const blobOf = (url: string) => new Blob(url.includes('.snm') ? [modelFile(fileOf(url).replace('.snm', ''))] : []);

beforeEach(() => {
  vi.stubGlobal('createImageBitmap', async (_b: Blob, o?: ImageBitmapOptions) => ({ width: o?.resizeWidth ?? 1024, height: 1024, close() {} }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('loadCast', () => {
  it('loads every character and gun, telling how far it has come', async () => {
    const shares: number[] = [];
    const asked: string[] = [];
    const cast = await loadCast({
      net: new EventTarget(),
      onProgress: (s) => shares.push(s),
      get: async (url) => {
        asked.push(fileOf(url));
        return blobOf(url);
      },
    });
    for (const name of CAST_NAMES) expect(cast[name].model.levels.length).toBeGreaterThanOrEqual(2);
    expect(cast.guns.gun('rocketShell').getAttribute('position').count).toBeGreaterThan(0);
    // The crate, what it holds and the ice of a freeze come with the soldier.
    expect(cast.supply.model('crate').getAttribute('position').count).toBeGreaterThan(0);
    expect(cast.supply.model('magnet').getAttribute('position').count).toBeGreaterThan(0);
    expect(cast.supply.textures.surface).toBeDefined();
    expect(cast.supply.ice.wrapS).toBe(RepeatWrapping);
    expect(asked).toContain('frost.webp');
    expect(cast.splats).toBeDefined();
    expect(asked).toContain('splats.webp');
    expect(new Set(asked).size).toBe(asked.length);
    expect(shares).toHaveLength(asked.length);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares.at(-1)).toBe(1);
    // Only textures with holes pay for the alpha test; torn cloth is seen from both sides.
    expect([cast.walkerA.cutout, cast.runner.cutout, cast.runner.twoSided, cast.tank.twoSided]).toEqual([true, false, true, false]);
    // The soldier and his guns have a surface texture, the zombies do without.
    expect([cast.soldier.textures.surface, cast.walkerA.textures.surface].map(Boolean)).toEqual([true, false]);
  });

  it('asks again for a file that failed, and only for that one', async () => {
    vi.useFakeTimers();
    const tries = new Map<string, number>();
    let done = false;
    const loading = loadCast({
      net: new EventTarget(),
      only: ['runner'],
      get: async (url) => {
        const f = fileOf(url);
        tries.set(f, (tries.get(f) ?? 0) + 1);
        if (f === 'runner_nrm.jpg' && tries.get(f) === 1) throw new Error('offline');
        return blobOf(url);
      },
    }).then((c) => {
      done = true;
      return c;
    });
    await vi.advanceTimersByTimeAsync(RETRY_SEC[0]! * 1000 - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await loading).runner.model.rig.parts.length).toBeGreaterThan(0);
    expect(Object.fromEntries(tries)).toEqual({ 'runner.snm': 1, 'runner_col.webp': 1, 'runner_nrm.jpg': 2 });
  });

  it('shrinks textures wider than asked for', async () => {
    const cast = await loadCast({ net: new EventTarget(), only: ['tank'], maxTexture: 512, get: async (url) => blobOf(url) });
    expect((cast.tank.textures.color.image as unknown as { width: number }).width).toBe(512);
  });
});
