/**
 * The city's modelled parts (kit.bin, written by scripts/city/kit.py):
 * balconies, broken wall tops and floor edges, roof machinery, rubble and
 * wrecked furniture, all in one file. The chunk builder copies them into a
 * chunk's own geometry, so they cost no draw calls of their own.
 */
import { persist, Reconnections } from '../../core/persist';

export interface KitPiece {
  first: number;
  count: number;
  firstIndex: number;
  indices: number;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  /** Corners that take the building's colour: [first, count] within the piece. */
  cloth: readonly (readonly [number, number])[];
}

export interface Kit {
  scale: number;
  uvScale: number;
  position: Int16Array;
  normal: Int8Array;
  /** Square root of the tint, and the layer. */
  colour: Uint8Array;
  uv: Int16Array;
  index: Uint16Array;
  pieces: Readonly<Record<string, KitPiece>>;
}

interface Header {
  scale: number;
  uvScale: number;
  vertices: number;
  indices: number;
  pieces: Record<string, { v: [number, number]; i: [number, number]; min: [number, number, number]; max: [number, number, number]; tint?: [number, number][] }>;
}

const MAGIC = 0x314b4e53; // "SNK1", little endian

export function parseKit(file: ArrayBuffer): Kit {
  const view = new DataView(file);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('not a kit file');
  const length = view.getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, length))) as Header;
  let at = 8 + length;
  const n = h.vertices;
  const take = <T>(make: (offset: number) => T, bytes: number): T => {
    const out = make(at);
    at += bytes;
    return out;
  };
  const position = take((o) => new Int16Array(file, o, n * 4), n * 8);
  const normal = take((o) => new Int8Array(file, o, n * 4), n * 4);
  const colour = take((o) => new Uint8Array(file, o, n * 4), n * 4);
  const uv = take((o) => new Int16Array(file, o, n * 2), n * 4);
  const index = take((o) => new Uint16Array(file, o, h.indices), h.indices * 2);
  const pieces = Object.fromEntries(
    Object.entries(h.pieces).map(([name, p]) => [
      name,
      { first: p.v[0], count: p.v[1], firstIndex: p.i[0], indices: p.i[1], min: p.min, max: p.max, cloth: p.tint ?? [] },
    ]),
  );
  return { scale: h.scale, uvScale: h.uvScale, position, normal, colour, uv, index, pieces };
}

export function pieceOf(kit: Kit, name: string): KitPiece {
  const p = kit.pieces[name];
  if (!p) throw new Error(`no such kit piece: ${name}`);
  return p;
}

/** Fetches the kit; tried again for as long as it takes. Works in a worker too. */
export async function loadKit(url: string, net: EventTarget = globalThis as unknown as EventTarget): Promise<Kit> {
  const link = new Reconnections(net);
  const file = await persist(
    async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.arrayBuffer();
    },
    link,
    (reason) => console.warn('The city parts did not load:', reason),
  );
  link.close();
  return parseKit(file);
}
