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
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { generateChunk } from '../sim/city-layout';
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
export const CHUNK_LAYERS: readonly LayerName[] = ['ground', 'props', 'buildings', 'glass'];
const ATTRIBUTES = [
  ['position', 3],
  ['normal', 3],
  ['color', 3],
  ['glow', 1],
] as const;
type AttributeName = (typeof ATTRIBUTES)[number][0];

export type ChunkArrays = Record<LayerName, Record<AttributeName, Float32Array>>;

/** Copies the chunk's attribute arrays out for postMessage (with their buffers to transfer). */
export function packChunk(geo: ChunkGeometry): { arrays: ChunkArrays; transfer: ArrayBuffer[] } {
  const arrays = {} as ChunkArrays;
  const transfer: ArrayBuffer[] = [];
  for (const layer of CHUNK_LAYERS) {
    const out = {} as Record<AttributeName, Float32Array>;
    for (const [name] of ATTRIBUTES) {
      const src = geo[layer].getAttribute(name).array as Float32Array;
      const copy = new Float32Array(src);
      out[name] = copy;
      transfer.push(copy.buffer);
    }
    arrays[layer] = out;
  }
  return { arrays, transfer };
}

export function unpackChunk(arrays: ChunkArrays): ChunkGeometry {
  const geo = {} as ChunkGeometry;
  for (const layer of CHUNK_LAYERS) {
    const g = new BufferGeometry();
    for (const [name, size] of ATTRIBUTES) g.setAttribute(name, new Float32BufferAttribute(arrays[layer][name], size));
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
): { response: WorkerReply; transfer: ArrayBuffer[] } {
  const geo = buildChunkGeometry(generateChunk(msg.cx, msg.cz, msg.seed), templatesFor(cache, msg.aoSamples));
  const { arrays, transfer } = packChunk(geo);
  for (const layer of CHUNK_LAYERS) geo[layer].dispose();
  return { response: { id: msg.id, arrays }, transfer };
}

export class SyncChunkBuilder implements ChunkBuilder {
  private readonly cache = new Map<number, PropTemplates>();

  /** Number of template caches (one per AO quality seen). */
  get templateSets(): number {
    return this.cache.size;
  }

  build(req: ChunkRequest, done: (geo: ChunkGeometry) => void): void {
    done(buildChunkGeometry(generateChunk(req.cx, req.cz, req.seed), templatesFor(this.cache, req.aoSamples)));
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
  private readonly fallback = new SyncChunkBuilder();
  private readonly waiting = new Map<number, Waiting>();
  private nextId = 1;

  /**
   * @param create returns the worker, or null where workers are unavailable.
   * @param warn reports a worker failure (the chunk is then built in place).
   */
  constructor(
    create: () => WorkerLike | null,
    private readonly warn: (msg: string) => void = (m) => console.warn(m),
  ) {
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
