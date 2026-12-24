/**
 * Where city chunks get built.
 *
 * Building a chunk (ground, buildings, copying prop templates) takes ~10 ms
 * on a desktop and several times that on a phone; baking ambient occlusion
 * into a new prop template takes up to ~130 ms. On the main thread that is a
 * visible hitch every time the survivor crosses into a new chunk, so the
 * game builds chunks in a module Web Worker (`city-worker.ts`) and only
 * wraps the finished arrays in geometries on the main thread.
 *
 * `SyncChunkBuilder` builds in place (tests, the lab, and the fallback when
 * a worker cannot start or fails).
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { generateChunk } from '../sim/city-layout';
import type { Kit } from './city/kit';
import { buildChunkGeometry, type ChunkGeometry, PropTemplates } from './city-chunk';

export interface ChunkRequest {
  cx: number;
  cz: number;
  /** World seed (WorldMap.seed): chunks are pure functions of (cx, cz, seed). */
  seed: number;
  /** AO rays per vertex for prop templates. */
  aoSamples: number;
}

/** Cancels a build whose result is no longer wanted (best effort). */
export type CancelBuild = () => void;

export interface ChunkBuilder {
  /** Builds a chunk; `done` may be called synchronously or later. */
  build(req: ChunkRequest, done: (geo: ChunkGeometry) => void): CancelBuild | void;
  dispose?(): void;
}

export type LayerName = keyof ChunkGeometry;
export const CHUNK_LAYERS: readonly LayerName[] = ['ground', 'marks', 'buildings', 'props'];

interface PackedAttribute {
  array: Float32Array | Uint8Array | Int8Array;
  size: number;
  normalized: boolean;
}

interface PackedMesh {
  attributes: Record<string, PackedAttribute>;
  index: Uint16Array | Uint32Array | null;
}

export type ChunkArrays = Record<LayerName, PackedMesh>;

/** Takes the chunk's arrays out for postMessage (with their buffers, which are handed over, not copied). */
export function packChunk(geo: ChunkGeometry): { arrays: ChunkArrays; transfer: ArrayBuffer[] } {
  const arrays = {} as ChunkArrays;
  const transfer: ArrayBuffer[] = [];
  for (const layer of CHUNK_LAYERS) {
    const g = geo[layer];
    const attributes: Record<string, PackedAttribute> = {};
    for (const [name, a] of Object.entries(g.attributes)) {
      const array = a.array as PackedAttribute['array'];
      attributes[name] = { array, size: a.itemSize, normalized: a.normalized };
      transfer.push(array.buffer as ArrayBuffer);
    }
    const index = (g.index?.array as PackedMesh['index'] | undefined) ?? null;
    if (index) transfer.push(index.buffer as ArrayBuffer);
    arrays[layer] = { attributes, index };
  }
  return { arrays, transfer };
}

export function unpackChunk(arrays: ChunkArrays): ChunkGeometry {
  const geo = {} as ChunkGeometry;
  for (const layer of CHUNK_LAYERS) {
    const g = new BufferGeometry();
    const { attributes, index } = arrays[layer];
    for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, new BufferAttribute(a.array, a.size, a.normalized));
    if (index) g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    geo[layer] = g;
  }
  return geo;
}

export interface BuildMessage extends ChunkRequest {
  type?: 'build';
  id: number;
}
export interface CancelMessage {
  type: 'cancel';
  id: number;
}
/** Sent once, first: where the modelled parts are. */
export interface KitMessage {
  type: 'kit';
  urls: string[];
}
export type WorkerReply = { id: number; arrays: ChunkArrays } | { id: number; error: string };

function templatesFor(cache: Map<number, PropTemplates>, aoSamples: number): PropTemplates {
  let t = cache.get(aoSamples);
  if (!t) {
    t = new PropTemplates({ aoSamples });
    cache.set(aoSamples, t);
  }
  return t;
}

/** The worker's job: one chunk request in, transferable arrays out. */
export function handleChunkRequest(
  msg: BuildMessage,
  cache: Map<number, PropTemplates>,
  kit: Kit,
): { response: WorkerReply; transfer: ArrayBuffer[] } {
  const geo = buildChunkGeometry(generateChunk(msg.cx, msg.cz, msg.seed), templatesFor(cache, msg.aoSamples), kit);
  const { arrays, transfer } = packChunk(geo);
  return { response: { id: msg.id, arrays }, transfer };
}

/** Builds in place. The modelled parts may still be on their way: requests wait for them. */
export class SyncChunkBuilder implements ChunkBuilder {
  private readonly cache = new Map<number, PropTemplates>();
  private kit: Kit | null = null;
  private coming: Promise<Kit> | null = null;

  constructor(private readonly source: Kit | (() => Promise<Kit>)) {
    if (typeof source !== 'function') this.kit = source;
  }

  /** Number of template caches (one per AO quality seen). */
  get templateSets(): number {
    return this.cache.size;
  }

  build(req: ChunkRequest, done: (geo: ChunkGeometry) => void): CancelBuild | void {
    const make = (kit: Kit) => done(buildChunkGeometry(generateChunk(req.cx, req.cz, req.seed), templatesFor(this.cache, req.aoSamples), kit));
    if (this.kit) {
      make(this.kit);
      return;
    }
    let wanted = true;
    this.coming ??= (this.source as () => Promise<Kit>)();
    void this.coming.then((kit) => {
      this.kit = kit;
      if (wanted) make(kit);
    });
    return () => {
      wanted = false;
    };
  }

  dispose(): void {
    for (const t of this.cache.values()) t.dispose();
    this.cache.clear();
  }
}

/** The part of a Worker the builder uses (a fake stands in for it in tests). */
export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

interface Waiting {
  req: ChunkRequest;
  done: (geo: ChunkGeometry) => void;
}

export class WorkerChunkBuilder implements ChunkBuilder {
  private worker: WorkerLike | null;
  private readonly fallback: SyncChunkBuilder;
  private readonly waiting = new Map<number, Waiting>();
  private nextId = 1;

  /**
   * @param create returns the worker, or null where workers are unavailable.
   * @param kitUrls where the modelled parts are; the worker fetches them itself.
   * @param loadKit fetches them here, should the worker fail.
   * @param warn reports a worker failure (the chunk is then built in place).
   */
  constructor(
    create: () => WorkerLike | null,
    kitUrls: readonly string[],
    loadKit: (urls: readonly string[]) => Promise<Kit>,
    private readonly warn: (msg: string) => void = (m) => console.warn(m),
  ) {
    this.fallback = new SyncChunkBuilder(() => loadKit(kitUrls));
    let w: WorkerLike | null = null;
    try {
      w = create();
    } catch (err) {
      this.warn(`city worker unavailable: ${String(err)}`);
    }
    this.worker = w;
    if (w) {
      w.onmessage = (e) => this.onReply(e.data as WorkerReply);
      w.onerror = (e) => this.onCrash(e);
      w.postMessage({ type: 'kit', urls: kitUrls.map((u) => new URL(u, globalThis.location?.href ?? 'http://localhost/').href) } satisfies KitMessage);
    }
  }

  build(req: ChunkRequest, done: (geo: ChunkGeometry) => void): CancelBuild | void {
    if (!this.worker) {
      this.fallback.build(req, done);
      return;
    }
    const id = this.nextId++;
    this.waiting.set(id, { req, done });
    const msg: BuildMessage = { type: 'build', id, ...req };
    this.worker.postMessage(msg);
    return () => {
      if (this.waiting.delete(id)) this.worker?.postMessage({ type: 'cancel', id } satisfies CancelMessage);
    };
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.waiting.clear();
    this.fallback.dispose();
  }

  private onReply(reply: WorkerReply): void {
    const w = this.waiting.get(reply.id);
    if (!w) return;
    this.waiting.delete(reply.id);
    if ('arrays' in reply) {
      w.done(unpackChunk(reply.arrays));
    } else {
      this.warn(`city worker failed on chunk ${w.req.cx},${w.req.cz}: ${reply.error}`);
      this.fallback.build(w.req, w.done);
    }
  }

  private onCrash(e: ErrorEvent): void {
    this.warn(`city worker crashed: ${e.message}`);
    this.worker?.terminate();
    this.worker = null;
    const pending = [...this.waiting.values()];
    this.waiting.clear();
    for (const w of pending) this.fallback.build(w.req, w.done);
  }
}
