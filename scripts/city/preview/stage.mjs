// What the tools here share: a page without a browser, and the game's own modules loaded through Vite.
// GAME=<folder> draws another checkout of the game (a git worktree of an older version, for a before and after).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
const OWN = resolve(HERE, '../../..');
export const GAME = resolve(process.env.GAME ?? OWN);
/** Decodes pictures: any Python with Pillow. */
const PYTHON = process.env.PYTHON ?? [join(OWN, '.models/venv/bin/python'), 'python3'].find((p) => p === 'python3' || existsSync(p));

/** The little of a browser that the scene asks for. Pictures and files are read from the disk. */
export async function fakePage() {
  const { createCanvas } = await import('gl');
  globalThis.self ??= globalThis;
  globalThis.window ??= Object.assign(new EventTarget(), { devicePixelRatio: 1, location: { search: '' }, matchMedia: () => ({ matches: false }) });
  const element = (tag) => {
    if (tag !== 'canvas') return { style: {}, prepend() {}, appendChild() {}, setAttribute() {}, remove() {} };
    const c = createCanvas(8, 8, { backend: 'swiftshader' });
    try {
      c.style = {};
    } catch {
      // Has one of its own.
    }
    c.setAttribute ??= () => {};
    c.remove ??= () => {};
    return c;
  };
  globalThis.document ??= { createElement: element, createElementNS: (_, t) => element(t), addEventListener() {}, hidden: false };
  globalThis.ImageData ??= class {
    constructor(data, width, height) {
      Object.assign(this, { data, width, height });
    }
  };
  const pathOf = (url) => {
    const p = decodeURIComponent(String(url).split('?')[0]).replace(/^\/Game\//, '/');
    return p.startsWith('/@fs/') ? p.slice(4) : GAME + p;
  };
  globalThis.fetch = async (url) => {
    const path = pathOf(url);
    const bytes = async () => bufferOf(path);
    return { ok: true, status: 200, arrayBuffer: bytes, blob: async () => ({ path, arrayBuffer: bytes }) };
  };
  const decoded = new Map();
  globalThis.createImageBitmap = async (blob, o = {}) => {
    const key = `${blob.path}:${o.resizeWidth ?? ''}`;
    if (!decoded.has(key)) {
      const raw = execFileSync(PYTHON, [join(HERE, 'decode.py'), blob.path, ...(o.resizeWidth ? [String(o.resizeWidth)] : [])], { maxBuffer: 1 << 30 });
      const [w, h] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
      const data = new Uint8ClampedArray(w * h * 4);
      data.set(raw.subarray(8));
      decoded.set(key, { w, h, data });
    }
    const { w, h, data } = decoded.get(key);
    return Object.assign(new ImageData(data, w, h), { close() {} });
  };
  return { createCanvas };
}

export function bufferOf(path) {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

/** `load('/src/…')` gives a module of the game; `close()` when done. */
export async function openGame() {
  const vite = createRequire(join(GAME, 'package.json')).resolve('vite');
  const { createServer } = await import(pathToFileURL(vite).href);
  const server = await createServer({
    root: GAME,
    configFile: join(GAME, 'vite.config.ts'),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  });
  return { load: (p) => server.ssrLoadModule(p), close: () => server.close() };
}

/** The kit, or null in a version from before it. */
export async function kitOf(load) {
  const files = ['kit', 'props'].map((n) => join(GAME, `src/assets/city/${n}.bin`)).filter((f) => existsSync(f));
  if (files.length === 0) return null;
  const { parseKit, joinKits } = await load('/src/render/city/kit.ts');
  const kits = files.map((f) => parseKit(bufferOf(f)));
  return joinKits ? joinKits(kits) : kits[0];
}
