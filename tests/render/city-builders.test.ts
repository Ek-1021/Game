import { describe, expect, it } from 'vitest';
import {
  type ChunkRequest,
  handleChunkRequest,
  packChunk,
  SyncChunkBuilder,
  unpackChunk,
  WorkerChunkBuilder,
  type WorkerLike,
} from '../../src/render/city-builders';
import { buildChunkGeometry, type ChunkGeometry, PropTemplates } from '../../src/render/city-chunk';
import { generateChunk } from '../../src/sim/city-layout';

const LAYERS = ['ground', 'props', 'buildings', 'glass'] as const;

function sameGeometry(a: ChunkGeometry, b: ChunkGeometry): void {
  for (const layer of LAYERS) {
    for (const attr of ['position', 'normal', 'color', 'glow']) {
      expect(Array.from(a[layer].getAttribute(attr).array)).toEqual(Array.from(b[layer].getAttribute(attr).array));
    }
  }
}

const req: ChunkRequest = { cx: 1, cz: -2, seed: 42, aoSamples: 2 };

describe('chunk transfer', () => {
  it('packs a chunk into transferable arrays and back without loss', () => {
    const g = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }));
    const { arrays, transfer } = packChunk(g);
    expect(transfer.length).toBe(16);
    sameGeometry(unpackChunk(arrays), g);
  });

  it('answers a worker request with the same chunk the main thread would build', () => {
    const cache = new Map<number, PropTemplates>();
    const { response } = handleChunkRequest({ id: 7, ...req }, cache);
    expect(response.id).toBe(7);
    if (!('arrays' in response)) throw new Error('expected arrays');
    const direct = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }));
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
  postMessage(data: ChunkRequest & { id: number }): void {
    queueMicrotask(() => {
      if (this.mode === 'crash') {
        this.onerror?.({ message: 'boom' } as ErrorEvent);
        return;
      }
      const reply =
        this.mode === 'ok' ? handleChunkRequest(data, this.cache).response : { id: data.id, error: 'failed' };
      this.onmessage?.({ data: reply } as MessageEvent);
    });
  }
  terminate(): void {}
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('WorkerChunkBuilder', () => {
  it('delivers worker-built chunks to the caller', async () => {
    const b = new WorkerChunkBuilder(() => new FakeWorker('ok'));
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    expect(got).toHaveLength(0);
    await flush();
    expect(got).toHaveLength(1);
    const direct = buildChunkGeometry(generateChunk(1, -2, 42), new PropTemplates({ aoSamples: 2 }));
    sameGeometry(got[0] as ChunkGeometry, direct);
  });

  it('falls back to building on the main thread when the worker fails', async () => {
    for (const mode of ['reply-error', 'crash'] as const) {
      const b = new WorkerChunkBuilder(() => new FakeWorker(mode), () => {});
      const got: ChunkGeometry[] = [];
      b.build(req, (g) => got.push(g));
      b.build({ ...req, cx: 0 }, (g) => got.push(g));
      await flush();
      expect(got).toHaveLength(2);
    }
  });

  it('builds on the main thread when workers are unavailable', () => {
    const b = new WorkerChunkBuilder(() => null);
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    expect(got).toHaveLength(1);
  });
});

describe('SyncChunkBuilder', () => {
  it('builds immediately, keeping one template cache per AO quality', () => {
    const b = new SyncChunkBuilder();
    const got: ChunkGeometry[] = [];
    b.build(req, (g) => got.push(g));
    expect(got).toHaveLength(1);
    expect(b.templateSets).toBe(1);
    b.build({ ...req, aoSamples: 3 }, (g) => got.push(g));
    expect(b.templateSets).toBe(2);
  });
});
