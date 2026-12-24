import { describe, expect, it } from 'vitest';
import {
  CHUNK_LAYERS,
  type ChunkRequest,
  type KitMessage,
  handleChunkRequest,
  packChunk,
  SyncChunkBuilder,
  unpackChunk,
  WorkerChunkBuilder,
  type WorkerLike,
} from '../../src/render/city-builders';
import type { Kit } from '../../src/render/city/kit';
import { buildChunkGeometry, type ChunkGeometry, PropTemplates } from '../../src/render/city-chunk';
import { generateChunk } from '../../src/sim/city-layout';
import { kit } from './city-stuff';

const KIT_URLS = ['/kit.bin', '/props.bin'];

const bytes = (a: ArrayLike<number>): Buffer => {
  const t = a as Float32Array;
  return Buffer.from(t.buffer, t.byteOffset, t.byteLength);
};

function sameGeometry(a: ChunkGeometry, b: ChunkGeometry): void {
  for (const layer of CHUNK_LAYERS) {
    expect(Object.keys(a[layer].attributes)).toEqual(Object.keys(b[layer].attributes));
    for (const [name, attr] of Object.entries(b[layer].attributes)) {
      const got = a[layer].getAttribute(name);
      expect([got.itemSize, got.normalized]).toEqual([attr.itemSize, attr.normalized]);
      // (toEqual on arrays this long is slow)
      expect(Buffer.compare(bytes(got.array), bytes(attr.array)), `${layer}.${name}`).toBe(0);
    }
    expect(a[layer].index === null).toBe(b[layer].index === null);
    if (b[layer].index) expect(Buffer.compare(bytes(a[layer].index!.array), bytes(b[layer].index!.array))).toBe(0);
  }
}

const req: ChunkRequest = { cx: 1, cz: -2, seed: 42, aoSamples: 2 };

describe('chunk transfer', () => {
  it('packs a chunk into transferable arrays and back without loss', () => {
    const g = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }), kit);
    const { arrays, transfer } = packChunk(g);
    // Each buffer once: a buffer handed over twice is an error.
    expect(new Set(transfer).size).toBe(transfer.length);
    sameGeometry(unpackChunk(arrays), g);
  });

  it('answers a worker request with the same chunk the main thread would build', () => {
    const cache = new Map<number, PropTemplates>();
    const { response } = handleChunkRequest({ id: 7, ...req }, cache, kit);
    expect(response.id).toBe(7);
    if (!('arrays' in response)) throw new Error('expected arrays');
    const direct = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }), kit);
    sameGeometry(unpackChunk(response.arrays), direct);
    expect(cache.has(2)).toBe(true);
  });
});

/** In-process stand-in for a module Worker running city-worker.ts. */
class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  private readonly cache = new Map<number, PropTemplates>();
  constructor(private readonly mode: 'ok' | 'reply-error' | 'crash') {}
  readonly kits: string[] = [];
  postMessage(data: (ChunkRequest & { id: number }) | KitMessage): void {
    if ('urls' in data) {
      this.kits.push(...data.urls);
      return;
    }
    queueMicrotask(() => {
      if (this.mode === 'crash') {
        this.onerror?.({ message: 'boom' } as ErrorEvent);
        return;
      }
      const reply =
        this.mode === 'ok' ? handleChunkRequest(data, this.cache, kit).response : { id: data.id, error: 'failed' };
      this.onmessage?.({ data: reply } as MessageEvent);
    });
  }
  terminate(): void {}
}

const loadKit = () => Promise.resolve(kit);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('WorkerChunkBuilder', () => {
  it('delivers worker-built chunks to the caller, having told the worker where the kit is', async () => {
    const worker = new FakeWorker('ok');
    const b = new WorkerChunkBuilder(() => worker, KIT_URLS, loadKit);
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    expect(got).toHaveLength(0);
    expect(worker.kits).toEqual(['http://localhost/kit.bin', 'http://localhost/props.bin']);
    await flush();
    expect(got).toHaveLength(1);
    const direct = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }), kit);
    sameGeometry(got[0] as ChunkGeometry, direct);
  });

  it('falls back to building on the main thread when the worker fails', async () => {
    for (const mode of ['reply-error', 'crash'] as const) {
      const b = new WorkerChunkBuilder(() => new FakeWorker(mode), KIT_URLS, loadKit, () => {});
      const got: ChunkGeometry[] = [];
      b.build(req, (g) => got.push(g));
      b.build({ ...req, cx: 0 }, (g) => got.push(g));
      await flush();
      expect(got).toHaveLength(2);
    }
  });

  it('builds on the main thread when workers are unavailable', async () => {
    const b = new WorkerChunkBuilder(() => null, KIT_URLS, loadKit);
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    await flush();
    expect(got).toHaveLength(1);
  });
});

describe('SyncChunkBuilder', () => {
  it('holds requests until the kit has come, and drops the ones cancelled meanwhile', async () => {
    let arrive = (_: Kit): void => {};
    const b = new SyncChunkBuilder(() => new Promise<Kit>((r) => (arrive = r)));
    const got: string[] = [];
    b.build(req, () => got.push('a'));
    const cancel = b.build({ ...req, cx: 0 }, () => got.push('b'));
    await flush();
    expect(got).toEqual([]);
    cancel?.();
    arrive(kit);
    await flush();
    expect(got).toEqual(['a']);
    // From now on at once.
    b.build(req, () => got.push('c'));
    expect(got).toEqual(['a', 'c']);
  });

  it('builds immediately, keeping one template cache per AO quality', () => {
    const b = new SyncChunkBuilder(kit);
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    expect(got).toHaveLength(1);
    expect(b.templateSets).toBe(1);
    b.build({ ...req, aoSamples: 3 }, (g) => got.push(g));
    expect(b.templateSets).toBe(2);
  });
});
